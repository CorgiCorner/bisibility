import {
  DEFAULT_WEAK_SPOT_THRESHOLD,
  WEAK_SPOT_MAX_KEYWORDS,
  WEAK_SPOT_RESULT_COUNT,
} from "@/lib/keyword-research/weak-spots";
import { primaryLocationKeyDescription } from "./legacy-market-input";
import { CANONICAL_KEY_MAX } from "./locations-search-contract";
import { paymentRequestFields, paymentResponseFields } from "./openapi-action-payment";
import { sdkName, usdCents } from "./openapi-sdk-schema";

const serpResult = {
  properties: {
    domain: {
      description: "Null when Google returned a redirect that could not be resolved.",
      type: ["string", "null"],
    },
    domain_rank: {
      description:
        "DataForSEO domain rank. 0 means the site has no known links and counts as weak. Null means the rank is unknown, and an unknown rank is never weak. A subdomain without links of its own takes the rank of its registrable domain.",
      maximum: 1000,
      minimum: 0,
      type: ["number", "null"],
    },
    own: {
      description: "The project's own site or one of its subdomains. It never counts as weak.",
      type: "boolean",
    },
    position: { minimum: 1, type: "integer" },
    title: { type: ["string", "null"] },
    url: { type: ["string", "null"] },
  },
  required: ["position", "domain", "url", "title", "domain_rank", "own"],
  type: "object",
  ...sdkName("KeywordSerpResult"),
};

export const serpStrengthSchema = {
  description:
    "The stored Google results of this keyword with the domain rank of every site. Null means there is no stored check, which is not the same as no weak spots.",
  properties: {
    checked_at: {
      description: "When the Google results were read.",
      format: "date-time",
      type: "string",
    },
    results: { items: serpResult, maxItems: WEAK_SPOT_RESULT_COUNT, type: "array" },
  },
  required: ["checked_at", "results"],
  type: ["object", "null"],
  ...sdkName("KeywordSerpStrength"),
};

const weakSpotsSchema = {
  description:
    "Summary of serp_strength at the default threshold. Null when serp_strength is null, so an unchecked keyword never reads as zero weak spots.",
  properties: {
    count: { description: "Sites below the threshold.", minimum: 0, type: "integer" },
    first_position: {
      description: "Best position held by a weak site. Null when there is none.",
      minimum: 1,
      type: ["integer", "null"],
    },
    threshold: {
      description: `A site is weak when its domain_rank is below this value. Always ${DEFAULT_WEAK_SPOT_THRESHOLD}.`,
      type: "integer",
    },
    unknown_count: {
      description:
        "Sites whose rank is unknown. When it is above 0, a count of 0 is not a complete answer.",
      minimum: 0,
      type: "integer",
    },
  },
  required: ["threshold", "count", "first_position", "unknown_count"],
  type: ["object", "null"],
  ...sdkName("KeywordWeakSpotsSummary"),
};

export const keywordWeakSpotsSchemas = {
  KeywordWeakSpotsRequest: {
    properties: {
      ...paymentRequestFields,
      connection_id: {
        description: "DataForSEO connection to use. No other provider supports this check.",
        maxLength: 120,
        minLength: 1,
        pattern: "^conn_[a-z][a-z0-9]{23}$",
        type: "string",
      },
      estimate_only: {
        default: false,
        description:
          "Return a free estimate. No provider request is made and no rows are returned.",
        type: "boolean",
      },
      fresh: {
        default: false,
        description: "Buy new Google results even when a check from the last 7 days is stored.",
        type: "boolean",
      },
      keywords: {
        items: { maxLength: 80, minLength: 1, type: "string" },
        maxItems: WEAK_SPOT_MAX_KEYWORDS,
        minItems: 1,
        type: "array",
      },
      location_key: {
        description: primaryLocationKeyDescription(
          "Results are read for its country and language. Defaults to the research market of the project.",
        ),
        example: "US",
        maxLength: CANONICAL_KEY_MAX,
        type: "string",
      },
      max_cost_cents: {
        minimum: 0,
        type: "integer",
        ...usdCents,
        description:
          "0 = stored results only; a keyword without a check from the last 7 days returns cost_limit_exceeded with estimated_cost_cents before paid work.",
      },
    },
    required: ["keywords"],
    type: "object",
  },
  KeywordWeakSpotsResponse: {
    properties: {
      ...paymentResponseFields,
      cached_count: {
        description: "Keywords answered from stored checks at no cost.",
        minimum: 0,
        type: "integer",
      },
      checked_count: {
        description: "Keywords checked by this request. 0 in an estimate.",
        minimum: 0,
        type: "integer",
      },
      checked_count_estimate: {
        description: "Keywords a paid request would check. Present only in an estimate.",
        minimum: 0,
        type: "integer",
      },
      cost_cents: {
        minimum: 0,
        type: "number",
        ...usdCents,
        description: "Provider cost of this request. 0 in an estimate.",
      },
      estimate: { description: "True only for estimate_only requests.", type: "boolean" },
      estimated_cost_cents: {
        minimum: 0,
        type: "number",
        ...usdCents,
        description: "The most a paid request can cost. Present only in an estimate.",
      },
      failed_count: {
        description:
          "Keywords that could not be checked. They have a null serp_strength and can be retried.",
        minimum: 0,
        type: "integer",
      },
      provider: { type: "string" },
      ranks_unavailable: {
        description:
          "True when positions were stored but some domain ranks could not be read. Repeat the request to read only the missing ranks.",
        type: "boolean",
      },
      rows: {
        items: {
          properties: {
            keyword: { type: "string" },
            serp_strength: serpStrengthSchema,
            weak_spots: weakSpotsSchema,
          },
          required: ["keyword", "serp_strength", "weak_spots"],
          type: "object",
          ...sdkName("KeywordWeakSpotsRow"),
        },
        type: "array",
      },
    },
    required: [
      "rows",
      "cached_count",
      "checked_count",
      "failed_count",
      "cost_cents",
      "provider",
      "ranks_unavailable",
    ],
    type: "object",
  },
} as const;
