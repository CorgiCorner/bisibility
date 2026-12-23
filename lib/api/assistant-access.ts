import "server-only";
import { appTokenPrincipal } from "./app-principal";
import { assistantPolicies } from "./assistant-registry";
import type { ApiAuth } from "./auth";
import { errorResponse } from "./responses";

type Operation = { operationId: string; path: string };

/** Project assistant operations, and the account ones a deployment adds under the same name. */
function isAssistantOperation({ operationId, path }: Operation) {
  return operationId in assistantPolicies || path.startsWith("/me/assistant/");
}

/**
 * The assistant answers a person in the first-party app. Personal tokens, project keys and MCP
 * tokens are refused, whatever their scopes, and the app needs the assistant scope as well.
 */
export function assistantAccessRefusal(
  auth: ApiAuth,
  operation: Operation,
  init: { headers: Headers; instance: string },
) {
  if (!isAssistantOperation(operation)) return null;
  const refuse = (assistant_code: string, detail: string) =>
    errorResponse("forbidden", detail, 403, { ...init, problemDetails: { assistant_code } });
  if (auth.kind !== "personal_token" || !appTokenPrincipal(auth))
    return refuse("app_token_required", "The assistant is available only in the bisibility app.");
  if (!auth.appGrant?.assistant)
    return refuse("scope_required", "Sign in to the app again to use the assistant.");
  return null;
}

/**
 * A read estimate stores nothing, so a key never creates a replay entry for it. Assistant writes
 * are replayed by their own request_id, which also covers a running answer.
 */
export function skipsIdempotencyKey(operationId: string) {
  return operationId === "estimateModelPlaygroundRun" || operationId in assistantPolicies;
}
