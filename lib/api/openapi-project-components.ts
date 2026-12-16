import { serpDeviceValues } from "@/lib/serp/constants";
import { VISIBILITY_DESCRIPTION } from "@/lib/visibility/definition";
import {
  deprecatedLegacyMarketField,
  legacyMarketNameOpenApiSchema,
  primaryLocationKeyDescription,
} from "./legacy-market-input";
import { defaultsReviewSchemas } from "./openapi-defaults-review";
import { projectDefaultsInspectionBudgetModeSchema } from "./openapi-page-indexing-components";
import { publicIdSchema } from "./openapi-public-id";
import {
  jitterMinutesContractSchema,
  scheduleTimezoneContractSchema,
} from "./openapi-schedule-schema";
import { openEnum, sdkName } from "./openapi-sdk-schema";

const defaultsTimezoneSchema = {
  ...scheduleTimezoneContractSchema,
  deprecated: true,
  description:
    "Ignored on writes; reads retain the stored time zone. Configure named schedules instead.",
};
const serpDeviceSchema = { enum: serpDeviceValues, type: "string", ...openEnum("Device") };
const writeModeSchema = {
  enum: ["active", "migration_hold", "migrated"],
  type: "string",
  ...openEnum("ProjectWriteMode"),
};
const locationKeySchema = { example: "ES/Andalusia/Malaga@en", type: "string" };
// Mirrors READINESS_REASONS in lib/projects/readiness; pinned by openapi-project-components.test.ts.
const readinessReasonValues = [
  "provider_not_connected",
  "provider_disabled",
  "needs_reauth",
  "project_read_only",
  "token_read_only",
] as const;

const readinessReasonSchema = {
  description: "Closed reason enum; null when the area is available.",
  enum: [...readinessReasonValues, null],
  type: ["string", "null"],
  // Open in SDKs like every response enum: a new reason must not break an older client.
  ...openEnum("ReadinessReason"),
};

const readinessAreaSchema = {
  properties: {
    available: { type: "boolean" },
    reason: readinessReasonSchema,
  },
  required: ["available", "reason"],
  type: "object",
  ...sdkName("ReadinessArea"),
};

const readinessSchema = {
  description:
    "Present on get_project responses; summarizes what the current credential can do on the project.",
  properties: {
    backlinks: readinessAreaSchema,
    domain_overview: readinessAreaSchema,
    keyword_research: readinessAreaSchema,
    search_performance: readinessAreaSchema,
    serp: {
      properties: {
        available: { type: "boolean" },
        primary_provider: {
          description: "Rank-data provider that would serve checks, regardless of availability.",
          type: ["string", "null"],
        },
        reason: readinessReasonSchema,
      },
      required: ["available", "reason", "primary_provider"],
      type: "object",
      ...sdkName("SerpReadiness"),
    },
    token_scope: {
      description: "What this credential may do: read or write.",
      enum: ["read", "write"],
      type: "string",
      ...openEnum("TokenScope"),
    },
    write_mode: writeModeSchema,
  },
  required: [
    "token_scope",
    "write_mode",
    "serp",
    "backlinks",
    "domain_overview",
    "keyword_research",
    "search_performance",
  ],
  type: "object",
  ...sdkName("ProjectReadiness"),
};

export const projectSchemas = {
  ...defaultsReviewSchemas,
  Project: {
    properties: {
      created_at: { format: "date-time", type: "string" },
      domain: { type: "string" },
      id: publicIdSchema("prj"),
      name: { type: "string" },
      readiness: readinessSchema,
      updated_at: { format: "date-time", type: "string" },
      write_mode: writeModeSchema,
    },
    required: ["id", "name", "domain", "created_at", "updated_at", "write_mode"],
    type: "object",
  },
  ProjectDefaults: {
    properties: {
      inspection_budget_mode: projectDefaultsInspectionBudgetModeSchema,
      city: { type: ["string", "null"] },
      country: {
        description: "Persisted default country for new keywords.",
        example: "United States",
        type: "string",
      },
      cron_expression: {
        type: ["string", "null"],
        deprecated: true,
        description: "Ignored. Configure recurrence with a named schedule.",
      },
      device: {
        ...serpDeviceSchema,
        description: "Persisted default device for new keywords and moved default-market keywords.",
      },
      frequency: {
        deprecated: true,
        description:
          "Ignored on writes and always manual on reads. Add keywords to a named schedule to enable recurring checks.",
        enum: ["paused", "manual", "daily", "weekly", "monthly", "custom_cron"],
        type: "string",
      },
      jitter_minutes: {
        ...jitterMinutesContractSchema,
        deprecated: true,
        description: "Ignored. Configure jitter on a named schedule.",
      },
      last_checked_at: { format: "date-time", type: ["string", "null"] },
      location_key: {
        ...locationKeySchema,
        description: "Persisted canonical location key for the default market.",
      },
      next_check_at: {
        format: "date-time",
        type: ["string", "null"],
        deprecated: true,
        description: "Always null. Read upcoming checks from named schedules or runs.",
      },
      project_id: publicIdSchema("prj"),
      serp_depth: { enum: [10, 20, 50, 100], type: "integer" },
      serp_stop_on_match: {
        description: "Effective early-stop policy; always false at Top20.",
        type: "boolean",
      },
      serp_stop_on_match_supported: {
        description:
          "Whether at least one enabled SERP provider for this project supports stop-on-match.",
        type: "boolean",
      },
      effective_serp_stop_on_match: {
        description:
          "Effective early-stop behavior based on depth and enabled SERP provider capabilities.",
        type: "boolean",
      },
      source: {
        description: "How the effective default market was selected.",
        enum: ["derived", "explicit", "fallback"],
        type: "string",
      },
      timezone: defaultsTimezoneSchema,
      updated_at: { format: "date-time", type: ["string", "null"] },
    },
    // biome-ignore format: compact required array keeps schema file under max-lines.
    required: [
      "project_id", "country", "city", "device", "frequency", "cron_expression", "timezone",
      "jitter_minutes", "last_checked_at", "location_key", "next_check_at",
      "serp_depth", "serp_stop_on_match", "serp_stop_on_match_supported", "effective_serp_stop_on_match", "source",
    ],
    type: "object",
  },
  ProjectDefaultsPatch: {
    properties: {
      review: { $ref: "#/components/schemas/ProjectDefaultsReview" },
      city: deprecatedLegacyMarketField(
        "Optional city name resolved within country when location_key is omitted.",
        { type: ["string", "null"] },
      ),
      country: legacyMarketNameOpenApiSchema(
        "Optional country selector when location_key is omitted. Provide together with device.",
      ),
      cron_expression: {
        type: ["string", "null"],
        deprecated: true,
        description: "Ignored. Configure recurrence with a named schedule.",
      },
      device: {
        ...serpDeviceSchema,
        description:
          "Optional device selector. Provide with country when location_key is omitted; with location_key it overrides the current default device.",
      },
      frequency: {
        deprecated: true,
        description:
          "Ignored on writes and always manual on reads. Add keywords to a named schedule to enable recurring checks.",
        enum: ["paused", "manual", "daily", "weekly", "monthly", "custom_cron"],
        type: "string",
      },
      jitter_minutes: {
        ...jitterMinutesContractSchema,
        deprecated: true,
        description: "Ignored. Configure jitter on a named schedule.",
      },
      location_key: {
        ...locationKeySchema,
        description: primaryLocationKeyDescription(
          "Updates the default market from a canonical location key. Country and city are resolved from the location catalog; device defaults to the current default device when omitted.",
        ),
      },
      serp_depth: {
        description:
          "Default number of SERP results scanned per rank check. Omitted keeps the stored depth.",
        enum: [10, 20, 50, 100],
        type: "integer",
      },
      serp_stop_on_match: {
        description:
          "Early-stop preference. Top20 always requests its full depth regardless of this value; false also disables early stopping at other depths.",
        type: "boolean",
      },
      timezone: defaultsTimezoneSchema,
    },
    required: [],
    type: "object",
  },
  ProjectOverview: {
    properties: {
      average_position: {
        description: "Mean current position among keywords with ranked observations.",
        type: ["number", "null"],
      },
      average_position_delta: {
        description: "Previous mean position minus current mean position.",
        type: ["number", "null"],
      },
      keywords_added_this_month: { minimum: 0, type: "integer" },
      last_check_at: { format: "date-time", type: ["string", "null"] },
      next_check_at: { format: "date-time", type: ["string", "null"] },
      position_distribution: {
        items: {
          properties: {
            count: { minimum: 0, type: ["integer", "null"] },
            max: { minimum: 1, type: "integer" },
            min: { minimum: 1, type: "integer" },
          },
          required: ["min", "max", "count"],
          type: "object",
          ...sdkName("PositionBucket"),
        },
        type: "array",
      },
      project_id: publicIdSchema("prj"),
      top_3_count: { minimum: 0, type: ["integer", "null"] },
      top_10_count: { minimum: 0, type: ["integer", "null"] },
      top_10_delta: { type: ["integer", "null"] },
      top_100_count: { minimum: 0, type: ["integer", "null"] },
      tracked_keyword_count: { minimum: 0, type: "integer" },
      visibility: {
        description: VISIBILITY_DESCRIPTION,
        maximum: 100,
        minimum: 0,
        type: ["number", "null"],
      },
      visibility_delta: {
        description: "Visibility change in percentage points.",
        type: ["number", "null"],
      },
    },
    required: [
      "project_id",
      "tracked_keyword_count",
      "keywords_added_this_month",
      "average_position",
      "average_position_delta",
      "top_3_count",
      "top_10_count",
      "top_10_delta",
      "top_100_count",
      "visibility",
      "visibility_delta",
      "position_distribution",
      "last_check_at",
      "next_check_at",
    ],
    type: "object",
  },
};
