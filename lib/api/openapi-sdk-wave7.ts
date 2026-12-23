import type { SdkOperationExtensions } from "./openapi-sdk-operations";

function assistant(group: string, method: string): SdkOperationExtensions {
  return {
    "x-bisibility-idempotency": "none",
    "x-bisibility-pagination": { style: "none" },
    "x-bisibility-sdk": { group, legacy: { go: [], python: [], ts: [] }, method },
  };
}

export const sdkWave7Operations: Record<string, SdkOperationExtensions> = {
  createAssistantTurn: assistant("assistant.turns", "create"),
  decideAssistantToolCall: assistant("assistant.toolCalls", "decide"),
  getAssistantConfig: assistant("assistant", "getConfig"),
  getAssistantConversation: assistant("assistant.conversations", "get"),
  listAssistantConversations: assistant("assistant.conversations", "list"),
  setAssistantFunding: assistant("assistant", "setFunding"),
  stopAssistantRun: assistant("assistant.runs", "stop"),
  streamAssistantRunEvents: assistant("assistant.runs", "events"),
};
export const sdkWave7ReadyOperationIds = Object.keys(sdkWave7Operations);
