import {
  DATA_SOURCE_IDS,
  DATA_SOURCE_REFRESH_KINDS,
  DATA_SOURCE_STATES,
  REFRESHABLE_SOURCES,
} from "@/lib/data-sources/model";
import { personalAccessTokenSecurity } from "./openapi-pat";
import { publicIdSchema } from "./openapi-public-id";
import { closedEnum, openEnum, sdkName } from "./openapi-sdk-schema";

const date = { format: "date-time", type: "string" };
const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });
const count = { minimum: 0, type: "integer" };
const nullableNumber = { type: ["number", "null"] };
const nullableInteger = { type: ["integer", "null"] };

/** Every listed property is always present; an unknown value is null, never absent. */
const record = (properties: Record<string, object>, name?: string) => ({
  type: "object",
  ...(name ? sdkName(name) : {}),
  properties,
  required: Object.keys(properties),
});

const dataSource = record({
  id: { enum: [...DATA_SOURCE_IDS], type: "string", ...openEnum("DataSourceID") },
  last_success_at: nullable(date),
  next_at: {
    ...nullable(date),
    description: "Next scheduled update. Null when nothing is scheduled or the source cannot run.",
  },
  reason: {
    description: "Machine-readable cause of a failed or paused source. New values may appear.",
    type: ["string", "null"],
  },
  refresh: {
    description:
      "free: refreshProjectData can update it at no cost. paid: a new value needs a charged request, such as a rank check. none: it updates on its own schedule or from its own operation.",
    enum: [...DATA_SOURCE_REFRESH_KINDS],
    type: "string",
    ...openEnum("DataSourceRefresh"),
  },
  refreshing: { description: "An update is queued or running now.", type: "boolean" },
  state: { enum: [...DATA_SOURCE_STATES], type: "string", ...openEnum("DataSourceState") },
});

const metrics = record(
  {
    domain_rating: nullableInteger,
    rankings: record(
      {
        average_position: nullableNumber,
        declined_count: count,
        improved_count: {
          ...count,
          description: "Keywords whose latest completed check is better than the one before it.",
        },
        keyword_count: count,
        last_check_at: nullable(date),
        ranked_count: count,
        top_10_count: count,
        top_3_count: count,
      },
      "ProjectSummaryRankings",
    ),
    search: {
      ...record(
        {
          average_position: nullableNumber,
          clicks: nullableInteger,
          clicks_delta: nullableInteger,
          clicks_series: { items: { type: "integer" }, type: "array" },
          impressions: nullableInteger,
          impressions_delta: nullableInteger,
        },
        "ProjectSummarySearch",
      ),
      description: "Google Search totals of the last 28 days. Deltas compare the 28 days before.",
    },
    site_audit: nullable(
      record(
        {
          errors: count,
          health_score: { maximum: 100, minimum: 0, type: "integer" },
          pages: count,
          partial: { type: "boolean" },
          warnings: count,
        },
        "ProjectSummarySiteAudit",
      ),
    ),
  },
  "ProjectSummaryMetrics",
);

export const projectDataSchemas = {
  DataSource: dataSource,
  ProjectDataSources: record({
    project_id: publicIdSchema("prj"),
    sources: { items: { $ref: "#/components/schemas/DataSource" }, type: "array" },
  }),
  ProjectRefresh: record({
    project_id: publicIdSchema("prj"),
    sources: {
      items: record(
        {
          id: { enum: [...REFRESHABLE_SOURCES], type: "string", ...openEnum("RefreshedSourceID") },
          next_allowed_at: nullable(date),
          reason: {
            description:
              "Why the source was skipped: activation_required, cooldown, needs_reauth, not_connected, paused or unavailable. New values may appear.",
            type: ["string", "null"],
          },
          status: {
            description:
              "queued: an update is pending, including one another request started. fresh: the newest available data is already stored.",
            enum: ["queued", "fresh", "skipped"],
            type: "string",
            ...openEnum("RefreshStatus"),
          },
        },
        "RefreshedSource",
      ),
      type: "array",
    },
  }),
  ProjectSummary: record({
    created_at: date,
    data_sources: { items: { $ref: "#/components/schemas/DataSource" }, type: "array" },
    domain: { type: ["string", "null"] },
    domain_verified: { type: "boolean" },
    id: publicIdSchema("prj"),
    is_default: { type: "boolean" },
    is_sample: { type: "boolean" },
    metrics,
    name: { type: "string" },
    role: {
      enum: ["owner", "admin", "member", "auditor", "viewer"],
      type: "string",
      ...openEnum("ProjectSummaryRole"),
    },
    unread_alert_count: count,
  }),
};

type Bearer = (
  summary: string,
  operationId: string,
  schema: object,
  requestSchema?: object,
  parameters?: object[],
) => object;

export function projectDataPaths(input: {
  bearer: Bearer;
  list: (schema: object) => object;
  ref: (name: string) => object;
}) {
  return {
    "/me/project-summaries": {
      get: {
        ...input.bearer(
          "List project summaries",
          "listProjectSummaries",
          input.list(input.ref("ProjectSummary")),
          undefined,
          [
            {
              description: "Maximum number of projects to return.",
              in: "query",
              name: "limit",
              schema: { default: 50, maximum: 50, minimum: 1, type: "integer" },
            },
            { $ref: "#/components/parameters/Cursor" },
          ],
        ),
        description:
          "Stored metrics, unread alerts and data freshness of every project the account belongs to. Reads only stored data and never starts an update.",
        security: personalAccessTokenSecurity,
      },
    },
    "/projects/{project_id}/data-sources": {
      get: {
        ...input.bearer(
          "Get project data freshness",
          "getProjectDataSources",
          input.ref("ProjectDataSources"),
        ),
        description:
          "When each stored source last updated, when it updates next, and what blocks it.",
      },
    },
    "/projects/{project_id}/refresh": {
      post: {
        ...input.bearer(
          "Refresh free project data",
          "refreshProjectData",
          input.ref("ProjectRefresh"),
          {
            ...sdkName("ProjectRefreshInput"),
            additionalProperties: false,
            properties: {
              sources: {
                description: "Sources to update. All free sources when omitted.",
                items: {
                  enum: [...REFRESHABLE_SOURCES],
                  type: "string",
                  ...closedEnum("RefreshableSource"),
                },
                maxItems: 10,
                minItems: 1,
                type: "array",
              },
            },
            type: "object",
          },
          [{ $ref: "#/components/parameters/IdempotencyKey" }],
        ),
        description:
          "Queues an update of the project's free sources and returns at once. Never runs a rank check or another charged request. Requests made while an update is pending join it.",
      },
    },
  };
}
