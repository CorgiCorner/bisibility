import { aiSearchQuery } from "@/lib/api/analytics-ai-search-input";
import { operationPath } from "./operation-path";
import type { RestCall } from "./rest-call";
import { query } from "./tool-arguments";
import type { JsonObject } from "./types";

export function dispatchAiSearchTool(name: string, input: JsonObject): RestCall | undefined {
  if (name !== "getAiSearchPerformance") return;
  const { project_id, ...args } = input;
  aiSearchQuery.parse(args);
  return {
    method: "GET",
    path: `${operationPath("getAiSearchPerformance", input)}${query(args, Object.keys(args))}`,
    projectId: typeof project_id === "string" ? project_id : undefined,
  };
}
