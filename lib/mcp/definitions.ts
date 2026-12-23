import "server-only";

import { availableInspectionModes } from "@/lib/presence/budget-mode";
import { aiSearchPerformanceTool } from "./ai-search-contract";
import canonicalContract from "./canonical-contract.json";
import { keywordWeakSpotsTool } from "./keyword-weak-spots-contract";
import { performanceTotalsTool } from "./performance-totals-contract";
import type { McpToolDefinition } from "./types";

export type { JsonObject, McpToolDefinition } from "./types";

export function getMcpToolDefinitions(): McpToolDefinition[] {
  const tools = structuredClone(canonicalContract) as McpToolDefinition[];
  const settings = tools.find((tool) => tool.name === "update_page_indexing_settings");
  const mode = (settings?.inputSchema.properties as Record<string, { enum?: string[] }> | undefined)
    ?.budget_mode;
  if (mode) mode.enum = availableInspectionModes();
  for (const addition of [performanceTotalsTool, aiSearchPerformanceTool, keywordWeakSpotsTool]) {
    if (!tools.some((tool) => tool.name === addition.name)) tools.push(structuredClone(addition));
  }
  return tools;
}
