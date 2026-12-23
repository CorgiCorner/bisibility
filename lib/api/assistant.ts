import "server-only";
import { assistantFailure, assistantOpaqueId } from "@/lib/assistant/access";
import {
  createAppTurn,
  decideAppTool,
  readAppConversation,
  stopAppRun,
} from "@/lib/assistant/app-actions";
import { appAssistantConfig, requireAppAssistant } from "@/lib/assistant/app-config";
import { appRunEventStream } from "@/lib/assistant/app-run-stream";
import { listAssistantConversations } from "@/lib/assistant/conversations";
import { trackFirstAppQuestion } from "@/lib/assistant/first-question";
import { saveAssistantFundingPreference } from "@/lib/assistant/funding-preference";
import type { AppTokenPrincipal } from "./app-principal";
import { assistantEventsQuerySchema, assistantFundingBodySchema } from "./assistant-inputs";
import { assistantWire } from "./assistant-wire";
import type { ApiContext } from "./context";
import { ApiInputError } from "./errors";
import { type ApiErrorCode, dataResponse, errorResponse } from "./responses";
import { readJsonBody } from "./surface";

const BODY_LIMIT = 64_000;

type Problem = { code: ApiErrorCode; status: number };
const PROBLEMS: Record<number, Problem> = {
  400: { code: "bad_request", status: 400 },
  401: { code: "unauthorized", status: 401 },
  403: { code: "forbidden", status: 403 },
  404: { code: "not_found", status: 404 },
  409: { code: "conflict", status: 409 },
  410: { code: "conflict", status: 409 },
  503: { code: "service_unavailable", status: 503 },
};
const DETAILS: Partial<Record<number, string>> = {
  400: "The assistant request is not valid.",
  401: "The app sign-in has ended.",
  404: "Not found.",
  409: "The assistant cannot do this in its current state.",
  503: "The assistant is not available now.",
};

/** The machine code is in details.assistant_code; the HTTP status stays the general meaning. */
export function assistantProblem(
  error: unknown,
  ctx: Pick<ApiContext, "headers" | "instance">,
): Response | null {
  const failure = assistantFailure(error);
  const problem = failure && PROBLEMS[failure.status];
  if (!failure || !problem) return null;
  return errorResponse(
    problem.code,
    DETAILS[problem.status] ?? "The assistant cannot answer this request.",
    problem.status,
    {
      headers: ctx.headers,
      instance: ctx.instance,
      problemDetails: { assistant_code: failure.code },
    },
  );
}

async function handle(ctx: ApiContext, principal: AppTokenPrincipal, project: string) {
  const [, , , resource, id, action] = ctx.path;
  const route = `${ctx.method} ${[resource, id && ":id", action].filter(Boolean).join("/")}`;
  const data = (value: unknown, status = 200) =>
    dataResponse(assistantWire(value), { headers: ctx.headers, status });
  const body = () =>
    readJsonBody(ctx, { limit: BODY_LIMIT }).catch((error: unknown) => {
      if (error instanceof SyntaxError) throw new ApiInputError("The body is not valid JSON.");
      throw error;
    });
  switch (route) {
    case "GET config":
      return data(await appAssistantConfig(principal, project));
    case "GET conversations":
      await requireAppAssistant(principal.userId);
      return data(await listAssistantConversations(project, principal.userId));
    case "GET conversations/:id":
      await requireAppAssistant(principal.userId);
      return data(await readAppConversation(principal, project, assistantOpaqueId(id ?? "")));
    case "POST turns": {
      const turn = await createAppTurn(principal, project, await body());
      if (!turn.replayed) await trackFirstAppQuestion(ctx.analyticsIdentity, turn.run);
      return data(turn, 202);
    }
    case "GET runs/:id/events": {
      const { after } = assistantEventsQuerySchema.parse(Object.fromEntries(ctx.url.searchParams));
      return appRunEventStream(principal, project, assistantOpaqueId(id ?? ""), after, ctx.req);
    }
    case "POST runs/:id/stop":
      return data(await stopAppRun(principal, project, assistantOpaqueId(id ?? "")));
    case "POST tool-calls/:id/decision":
      return data(
        await decideAppTool(principal, project, assistantOpaqueId(id ?? ""), await body()),
        202,
      );
    case "PUT funding": {
      await requireAppAssistant(principal.userId);
      const choice = assistantFundingBodySchema.parse(await body());
      return data(await saveAssistantFundingPreference(principal.userId, { ...choice, project }));
    }
    default:
      return null;
  }
}

export async function assistantRoute(ctx: ApiContext) {
  const project = ctx.path[1];
  // The router refused every other credential; without the app identity nothing here may run.
  if (!project || !ctx.appPrincipal) return null;
  try {
    return await handle(ctx, ctx.appPrincipal, project);
  } catch (error) {
    const problem = assistantProblem(error, ctx);
    if (problem) return problem;
    throw error;
  }
}
