import "server-only";
import type { ProjectPrincipal } from "@/lib/api/app-principal";
import { handleNativeSessionApiRequest } from "@/lib/api/native-session";
import { scheduleToolScope } from "@/lib/mcp/schedule-tool-scope";
import { mcpToolRestCall } from "@/lib/mcp/tools";
import { bindAssistantToolArgs } from "./tool-arguments";
import { findAssistantTool } from "./tool-policy";
import { safeAssistantToolResult } from "./tool-results";

/** Room for 100 keywords with ten ranking sites each. Larger bodies are not read to the end. */
const MAX_RESPONSE_CHARS = 400_000;

/** Only read tools enter here. Writes require the separate persisted approval path. */
export async function dispatchAssistantReadTool(
  name: string,
  input: unknown,
  principal: ProjectPrincipal,
  projectPublicId: string,
  callId: string,
) {
  const entry = findAssistantTool(name);
  if (entry?.category !== "read")
    throw new Error("Assistant tool requires approval or is excluded");
  const args = bindAssistantToolArgs(input, projectPublicId);
  const scope = scheduleToolScope(name, args);
  if (scope) return dispatchBoundScheduleTool(name, args, principal, callId);
  const rest = mcpToolRestCall(name, args);
  return dispatchBoundRestCall(rest, principal, projectPublicId, callId);
}

export async function dispatchBoundScheduleTool(
  name: string,
  args: Record<string, unknown>,
  principal: ProjectPrincipal,
  callId: string,
) {
  const { dispatchScheduleTool } = await import("@/lib/mcp/schedule-tools");
  const result = await dispatchScheduleTool(name, args, principal, `assistant-tool:${callId}`);
  const raw: unknown = result.payload;
  const payload = safeAssistantToolResult(raw);
  // A schedule review token binds this actor, project, and change; writes still need approval.
  if (
    name === "preview_schedule_change" &&
    result.ok &&
    raw &&
    typeof raw === "object" &&
    "preview_token" in raw &&
    typeof raw.preview_token === "string" &&
    payload &&
    typeof payload === "object" &&
    "expected_revision" in payload
  )
    return { ...result, payload: { ...payload, preview_token: raw.preview_token } };
  return { ...result, payload };
}

/** Internal transport: callers must first enforce read policy or claim an approved call. */
export async function dispatchBoundRestCall(
  rest: import("@/lib/mcp/rest-call").RestCall,
  principal: ProjectPrincipal,
  projectPublicId: string,
  callId: string,
) {
  const headers = new Headers({
    "x-bisibility-project": projectPublicId,
    "idempotency-key": `assistant-tool:${callId}`,
  });
  if (rest.preferAsync) headers.set("prefer", "respond-async");
  let body: string | undefined;
  if (rest.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(rest.body);
  }
  const url = new URL(`https://assistant.local/api/v1${rest.path}`);
  const path = url.pathname
    .replace(/^\/api\/v1\/?/, "")
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  const response = await handleNativeSessionApiRequest(
    new Request(url, { method: rest.method, headers, body }),
    path,
    principal,
  );
  const reader = response.body?.getReader();
  let text = "";
  if (reader) {
    const decoder = new TextDecoder();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) {
        text += decoder.decode();
        break;
      }
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > MAX_RESPONSE_CHARS) {
        await reader.cancel();
        return {
          ok: response.ok,
          status: response.status,
          payload: { summary: "Result was too large to include." },
        };
      }
    }
  }
  let payload: unknown = text;
  if ((response.headers.get("content-type") ?? "").includes("json")) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { summary: "Invalid response." };
    }
  }
  return { ok: response.ok, status: response.status, payload: safeAssistantToolResult(payload) };
}
