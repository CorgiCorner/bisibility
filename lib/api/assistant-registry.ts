import { policy } from "./operation-policy-helpers";

const base = "/projects/{project_id}/assistant";

/**
 * Asking, stopping and deciding need project access, not write scope: what the answer may change
 * is checked for each tool against the role and the token.
 */
export const assistantPolicies = {
  createAssistantTurn: policy("POST", `${base}/turns`, "read", "read"),
  decideAssistantToolCall: policy(
    "POST",
    `${base}/tool-calls/{tool_call_id}/decision`,
    "read",
    "read",
  ),
  getAssistantConfig: policy("GET", `${base}/config`, "read"),
  getAssistantConversation: policy("GET", `${base}/conversations/{conversation_id}`, "read"),
  listAssistantConversations: policy("GET", `${base}/conversations`, "read"),
  setAssistantFunding: policy("PUT", `${base}/funding`, "write", "read"),
  stopAssistantRun: policy("POST", `${base}/runs/{run_id}/stop`, "read", "read"),
  streamAssistantRunEvents: policy("GET", `${base}/runs/{run_id}/events`, "read"),
} as const;

export type AssistantOperationId = keyof typeof assistantPolicies;

const free = { handler: "lib/api/assistant.ts", kind: "free" } as const;

/** The answer is billed by the assistant's own accounting, never as a provider request. */
export const assistantFreeOperations = {
  createAssistantTurn: free,
  decideAssistantToolCall: free,
  getAssistantConfig: free,
  getAssistantConversation: free,
  listAssistantConversations: free,
  setAssistantFunding: free,
  stopAssistantRun: free,
  streamAssistantRunEvents: free,
} as const satisfies Record<AssistantOperationId, typeof free>;

/** Conversations, runs and tool calls have server-issued opaque IDs, not prefixed public IDs. */
export const assistantOpaqueIdParameters: Readonly<Record<string, string>> = {
  decideAssistantToolCall: "tool_call_id",
  getAssistantConversation: "conversation_id",
  stopAssistantRun: "run_id",
  streamAssistantRunEvents: "run_id",
};
