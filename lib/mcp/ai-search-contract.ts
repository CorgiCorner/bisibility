import { aiSearchQueryProperties, aiSearchSchemas } from "@/lib/api/openapi-analytics-ai-search";
import { mcpPublicIdSchema } from "./public-id-schema";
import type { McpToolDefinition } from "./types";

const outputSchema = JSON.parse(
  JSON.stringify({
    ...aiSearchSchemas.AiSearchPerformanceResponse,
    $defs: {
      AiSearchMetrics: aiSearchSchemas.AiSearchMetrics,
      AiSearchRow: aiSearchSchemas.AiSearchRow,
      AiSearchCoverage: aiSearchSchemas.AiSearchCoverage,
      AiSearchPagination: aiSearchSchemas.AiSearchPagination,
    },
  }).replaceAll("#/components/schemas/", "#/$defs/"),
);

// Hosted addition until the maintained standalone contract includes this operation.
export const aiSearchPerformanceTool = {
  name: "get_ai_search_performance" as const,
  title: "Get AI Search performance",
  description:
    "Read finalized AI Search clicks, impressions and CTR by date, page, country or device. For Web Search, these numbers are a subset of Web Search totals and must not be added to them. Date and page use stored data, and country and device use a quota-accounted live read. Returns site-wide totals, coverage and the next offset.",
  annotations: { destructiveHint: false, openWorldHint: true, readOnlyHint: true },
  execution: { taskSupport: "forbidden" },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["project_id"],
    properties: {
      project_id: {
        ...mcpPublicIdSchema("prj"),
        description: "Project with a Search Console property.",
      },
      ...aiSearchQueryProperties,
    },
  },
  outputSchema,
} satisfies McpToolDefinition;
