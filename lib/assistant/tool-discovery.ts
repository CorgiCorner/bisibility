import { scheduleToolNames } from "@/lib/mcp/schedule-tool-scope";
import type { JSONSchema7 } from "@ai-sdk/provider";
import { ASSISTANT_TOOL_POLICY, type AssistantCanonicalTool } from "./tool-policy";

export const ASSISTANT_TOOL_GROUPS = [
  "keywords",
  "rankings",
  "research",
  "backlinks",
  "alerts",
  "competitors",
  "ai_visibility",
  "site_audit",
  "indexing",
  "traffic",
  "reports",
  "saved_views",
] as const;
export type AssistantToolGroup = (typeof ASSISTANT_TOOL_GROUPS)[number];
const groups: Record<AssistantToolGroup, RegExp> = {
  keywords: /keyword/,
  rankings: /rank|sitemap_monitor|schedule/,
  research: /research|cost_estimate/,
  backlinks: /backlink|domain_overview/,
  alerts: /alert|signal/,
  competitors: /competitor/,
  ai_visibility: /prompt|brand_visibility|ai_research/,
  site_audit: /site_audit/,
  indexing: /index|sitemap/,
  traffic: /traffic|performance/,
  reports: /report|project_context/,
  saved_views: /saved_view|saved_keyword/,
};
const intent: Record<AssistantToolGroup, RegExp> = {
  keywords: /keyword|phrase|track|add/i,
  rankings: /rank|position|serp|schedule/i,
  research: /research|suggest|discover/i,
  backlinks: /backlink|domain|link/i,
  alerts: /alert|signal/i,
  competitors: /competitor|rival/i,
  ai_visibility: /prompt|ai visibility|brand visibility/i,
  site_audit: /audit|site health/i,
  indexing: /index|sitemap/i,
  traffic: /traffic|search console|search-console|ai search|ai overviews?|ai mode/i,
  reports: /report|summary|summarize|context/i,
  saved_views: /saved view|saved keyword/i,
};
export const SELECT_TOOL_GROUPS = {
  name: "select_tool_groups",
  title: "Select tool groups",
  description:
    "Request relevant tool groups for the next step; this does not execute project actions.",
  inputSchema: {
    type: "object",
    properties: {
      groups: {
        type: "array",
        items: { type: "string", enum: ASSISTANT_TOOL_GROUPS },
        maxItems: ASSISTANT_TOOL_GROUPS.length,
      },
    },
    required: ["groups"],
    additionalProperties: false,
  },
};

type OfferedTool = AssistantCanonicalTool | typeof SELECT_TOOL_GROUPS;

/**
 * What the model receives for one tool. The server binds the project to every call, so the model
 * is never asked for its ID.
 */
export function modelToolDefinition({ name, description, inputSchema }: OfferedTool) {
  const { properties, required, ...rest } = inputSchema as JSONSchema7;
  if (!properties || !("project_id" in properties))
    return { name, description, inputSchema: inputSchema as JSONSchema7 };
  const { project_id: _bound, ...own } = properties;
  return {
    name,
    description,
    inputSchema: {
      ...rest,
      properties: own,
      required: (required ?? []).filter((key) => key !== "project_id"),
    } satisfies JSONSchema7,
  };
}
const sentSize = (tool: OfferedTool) => JSON.stringify(modelToolDefinition(tool)).length;

/** Limits both the number of schemas and the serialized input size without mutating schemas. */
export function discoverAssistantTools(
  text: string,
  pagePath: string,
  selected: readonly AssistantToolGroup[] = [],
  readOnly = false,
): OfferedTool[] {
  const active = new Set<AssistantToolGroup>(
    selected.filter((group) => ASSISTANT_TOOL_GROUPS.includes(group)),
  );
  const context = `${text.slice(0, 8000)} ${pagePath.slice(0, 300)}`;
  for (const group of ASSISTANT_TOOL_GROUPS) if (intent[group].test(context)) active.add(group);
  const core = ["get_project", "list_keywords"];
  const candidates = ASSISTANT_TOOL_POLICY.filter(
    ({ tool, category }) =>
      category !== "excluded" &&
      (!readOnly ||
        (category === "read" && tool.name !== scheduleToolNames.previewScheduleChange)) &&
      (core.includes(tool.name) || [...active].some((group) => groups[group].test(tool.name))),
  );
  // Groups take turns, reads before writes, so a large group cannot use up the whole limit and
  // leave another requested group without a single tool.
  const turn = new Map<string, number>(core.map((name) => [name, -1]));
  for (const group of active) {
    const own = candidates.filter(({ tool }) => groups[group].test(tool.name));
    own.sort((a, b) => Number(b.category === "read") - Number(a.category === "read"));
    own.forEach(({ tool }, index) => {
      turn.set(tool.name, Math.min(turn.get(tool.name) ?? index, index));
    });
  }
  candidates.sort((a, b) => (turn.get(a.tool.name) ?? 0) - (turn.get(b.tool.name) ?? 0));
  const result: OfferedTool[] = [SELECT_TOOL_GROUPS];
  let characters = sentSize(SELECT_TOOL_GROUPS);
  for (const { tool } of candidates) {
    const size = sentSize(tool);
    if (result.length >= 24) break;
    if (characters + size > 24000) continue;
    result.push(tool);
    characters += size;
  }
  return result;
}
