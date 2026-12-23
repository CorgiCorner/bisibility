import { assertKnownWeakSpotsInput } from "./keyword-weak-spots-contract";
import { operationPath } from "./operation-path";
import type { JsonObject } from "./types";

type ResearchToolCall = {
  body?: unknown;
  method: "GET" | "POST";
  path: string;
  projectId?: string;
};

function projectId(input: JsonObject) {
  const value = input.project_id;
  if (typeof value !== "string" || !value.trim()) throw new Error("project_id is required.");
  return value;
}

function query(input: JsonObject) {
  const params = new URLSearchParams();
  for (const key of [
    "seed",
    "mode",
    "result_limit",
    "connection_id",
    "include_clickstream",
    "fresh",
    "estimate_only",
    "max_cost_cents",
  ]) {
    const value = input[key];
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  return params.size ? `?${params}` : "";
}

function estimateQuery(input: JsonObject) {
  const params = new URLSearchParams({ estimate_only: "true" });
  for (const key of ["seed", "mode", "result_limit", "include_clickstream", "max_cost_cents"]) {
    const value = input[key];
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  return `?${params}`;
}

export function dispatchKeywordResearchTool(
  name: string,
  input: JsonObject,
): ResearchToolCall | null {
  if (
    name !== "research_keywords" &&
    name !== "estimateKeywordResearchCost" &&
    name !== "get_keyword_metrics" &&
    name !== "find_keyword_weak_spots"
  ) {
    return null;
  }
  if (name === "find_keyword_weak_spots") assertKnownWeakSpotsInput(input);
  const id = projectId(input);
  const selection = { project_id: id };
  if (name === "research_keywords") {
    return {
      method: "GET",
      path: `${operationPath("researchKeywords", selection)}${query(input)}`,
      projectId: id,
    };
  }
  if (name === "estimateKeywordResearchCost") {
    return {
      method: "GET",
      path: `${operationPath("researchKeywords", selection)}${estimateQuery(input)}`,
      projectId: id,
    };
  }
  return {
    body: Object.fromEntries(Object.entries(input).filter(([key]) => key !== "project_id")),
    method: "POST",
    path: operationPath(
      name === "get_keyword_metrics" ? "getKeywordMetrics" : "findKeywordWeakSpots",
      selection,
    ),
    projectId: id,
  };
}
