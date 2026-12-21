import "server-only";

import { errorResponse, resourceResponse } from "@/lib/api/responses";
import { getSession } from "@/lib/auth/session";
import { redactOpsText } from "@/lib/ops/redact-text";
import { resolveProjectAccess } from "@/lib/queries/_auth";
import { readRealtimeOperations } from "@/lib/realtime/operations-data";
import { canReadStream } from "@/lib/realtime/stream-access";
import { isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";
import { unstable_rethrow } from "next/navigation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const instance = "urn:bisibility:api:operations";

function readErrorCode(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("code" in value)) {
    return undefined;
  }
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function readDatabaseCode(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("meta" in value)) {
    return undefined;
  }
  const meta = (value as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null || !("code" in meta)) {
    return undefined;
  }
  const code = (meta as { code?: unknown }).code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function logOperationsReadError(error: unknown, projectRef: string | null) {
  const stack =
    error instanceof Error && error.stack
      ? redactOpsText(error.stack.split("\n").slice(0, 8).join("\n"), 800)
      : undefined;
  console.error("[api/operations] Failed to read operations", {
    databaseCode: readDatabaseCode(error),
    errorCode: readErrorCode(error),
    errorName: error instanceof Error ? error.name : typeof error,
    message: redactOpsText(error, 500),
    projectRef,
    ...(stack ? { stack } : {}),
  });
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return errorResponse("unauthorized", "Authentication is required.", 401, {
      headers,
      instance,
    });
  }

  let projectRef: string | null = null;
  try {
    projectRef = new URL(request.url).searchParams.get("project");
    if (!projectRef) {
      return errorResponse("bad_request", "Project is required.", 400, { headers, instance });
    }
    const { projectId } = await resolveProjectAccess(projectRef);
    if (!(await canReadStream(session, projectId))) {
      return errorResponse("unauthorized", "Authentication is required.", 401, {
        headers,
        instance,
      });
    }
    const operationData = await readRealtimeOperations(projectId, session.user.id);
    if (!(await canReadStream(session, projectId))) {
      return errorResponse("unauthorized", "Authentication is required.", 401, {
        headers,
        instance,
      });
    }
    return resourceResponse(operationData, { headers });
  } catch (error) {
    unstable_rethrow(error);
    if (isHTTPAccessFallbackError(error)) throw error;
    logOperationsReadError(error, projectRef);
    return errorResponse("internal_server_error", "Operations are unavailable.", 500, {
      headers,
      instance,
    });
  }
}
