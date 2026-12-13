import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
} from "@/lib/search-insights/constants";
import {
  AI_SEARCH_API_DEFAULT_LIMIT,
  AI_SEARCH_API_DEFAULT_PERIOD,
  AI_SEARCH_API_MAX_DAYS,
  AI_SEARCH_API_MAX_LIMIT,
  AI_SEARCH_API_MAX_OFFSET,
  AI_SEARCH_API_PERIODS,
  AI_SEARCH_API_PROPERTY_LENGTH,
  AI_SEARCH_DIMENSIONS,
} from "./analytics-ai-search-input";
import { problemResponse } from "./openapi-problem";
import { closedEnum, openEnum } from "./openapi-sdk-schema";

const date = { type: "string", format: "date" };
const inputDate = {
  ...date,
  description: `An inclusive Pacific calendar date. History starts on ${GSC_GEN_AI_HISTORY_START}. Supply both dates or use period. A window contains at most ${AI_SEARCH_API_MAX_DAYS} days and ends on or before the latest finalized AI Search day.`,
};

export const aiSearchQueryProperties = {
  property: {
    type: "string",
    minLength: 1,
    maxLength: AI_SEARCH_API_PROPERTY_LENGTH,
    description:
      "Search Console property. Defaults to the project's current property. An archived property supports stored dimensions only.",
  },
  search_type: {
    type: "string",
    enum: SEARCH_INSIGHTS_AI_SEARCH_TYPES,
    default: "web",
    ...closedEnum("AiSearchTypeInput"),
    description: "Search surface.",
  },
  dimension: {
    type: "string",
    enum: AI_SEARCH_DIMENSIONS,
    default: "date",
    ...closedEnum("AiSearchDimensionInput"),
    description:
      "Group by date, page, country or device. Date and page use stored data. Country and device make a quota-accounted, cached live read.",
  },
  period: {
    type: "string",
    enum: AI_SEARCH_API_PERIODS,
    ...closedEnum("AiSearchPeriodInput"),
    description: `Trailing days ending on the latest finalized AI Search day and clipped to the history floor. Defaults to ${AI_SEARCH_API_DEFAULT_PERIOD} when no dates are supplied.`,
  },
  start_date: inputDate,
  end_date: inputDate,
  limit: {
    type: "integer",
    minimum: 1,
    maximum: AI_SEARCH_API_MAX_LIMIT,
    default: AI_SEARCH_API_DEFAULT_LIMIT,
    description: "Maximum number of rows to return.",
  },
  offset: {
    type: "integer",
    minimum: 0,
    default: 0,
    maximum: AI_SEARCH_API_MAX_OFFSET,
    description: "Number of rows to skip. Use result.next_offset to continue.",
  },
};

export const aiSearchParameters = Object.entries(aiSearchQueryProperties).map(([name, value]) => {
  const { description, ...schema } = value;
  return { in: "query", name, description, schema };
});

export function withAiSearchProblems(operation: object) {
  const { responses } = operation as { responses: Record<string, object> };
  return {
    ...operation,
    responses: {
      ...responses,
      "404": problemResponse(
        "No eligible property, finalized data, or live source for this dimension.",
      ),
      "422": problemResponse("Provider authorization must be renewed."),
      "504": problemResponse("The Search Console read deadline was reached."),
    },
  };
}

const count = { type: "integer", minimum: 0 };
const nullableCount = { type: ["integer", "null"], minimum: 0 };
const metrics = {
  clicks: count,
  impressions: count,
  ctr: {
    type: ["number", "null"],
    minimum: 0,
    description: "Clicks divided by impressions. Null when there are no impressions.",
  },
};
const metricKeys = Object.keys(metrics);

export const aiSearchSchemas = {
  AiSearchMetrics: {
    type: "object",
    required: metricKeys,
    properties: metrics,
  },
  AiSearchRow: {
    type: "object",
    required: ["key", ...metricKeys],
    properties: {
      key: { type: "string", description: "The date, page URL, country code or device value." },
      ...metrics,
    },
  },
  AiSearchCoverage: {
    type: "object",
    required: ["data_through", "history_floor", "fully_covered"],
    properties: {
      data_through: {
        type: ["string", "null"],
        format: "date",
        description:
          "Newest finalized partition for a stored dimension, or the end of the successful finalized live request. Null when no partition is stored for the dimension.",
      },
      history_floor: { ...date, description: "Earliest possible AI Search date." },
      fully_covered: {
        type: "boolean",
        description:
          "Every requested day is covered by finalized data for both the breakdown and the aggregate totals. This describes calendar coverage, independent of source row limits.",
      },
    },
  },
  AiSearchPagination: {
    type: "object",
    required: ["next_offset", "row_cap", "rows_returned"],
    properties: {
      next_offset: {
        ...nullableCount,
        maximum: AI_SEARCH_API_MAX_OFFSET,
        description: "Offset for the next available page within the supported range, or null.",
      },
      row_cap: { type: "integer", minimum: 1, maximum: AI_SEARCH_API_MAX_LIMIT },
      rows_returned: count,
    },
  },
  AiSearchPerformanceResponse: {
    type: "object",
    description:
      "For Web Search, finalized AI Search numbers are a subset of Web Search totals and must not be added to them. The same rule applies within other search surfaces. Query and position are unsupported.",
    required: [
      "property",
      "search_type",
      "dimension",
      "start_date",
      "end_date",
      "source",
      "rows",
      "totals",
      "coverage",
      "result",
    ],
    properties: {
      property: { type: "string" },
      search_type: {
        type: "string",
        enum: SEARCH_INSIGHTS_AI_SEARCH_TYPES,
        ...openEnum("AiSearchType"),
      },
      dimension: { type: "string", enum: AI_SEARCH_DIMENSIONS, ...openEnum("AiSearchDimension") },
      start_date: date,
      end_date: date,
      source: { type: "string", enum: ["stored", "live"], ...openEnum("AiSearchSource") },
      rows: { type: "array", items: { $ref: "#/components/schemas/AiSearchRow" } },
      totals: {
        $ref: "#/components/schemas/AiSearchMetrics",
        description:
          "Stored site-wide date aggregates for the window, independent of the breakdown and page. With incomplete aggregate coverage, totals include only available data.",
      },
      coverage: { $ref: "#/components/schemas/AiSearchCoverage" },
      result: { $ref: "#/components/schemas/AiSearchPagination" },
    },
  },
};
