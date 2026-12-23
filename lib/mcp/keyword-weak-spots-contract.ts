import { ApiInputError } from "@/lib/api/errors";
import { primaryLocationKeyDescription } from "@/lib/api/legacy-market-input";
import { CANONICAL_KEY_MAX } from "@/lib/api/locations-search-contract";
import {
  DEFAULT_WEAK_SPOT_THRESHOLD,
  WEAK_SPOT_MAX_KEYWORDS,
} from "@/lib/keyword-research/weak-spots";
import { mcpPublicIdSchema } from "./public-id-schema";
import type { JsonObject, McpToolDefinition } from "./types";

// Hosted addition until the maintained standalone contract includes this operation.
export const keywordWeakSpotsTool = {
  name: "find_keyword_weak_spots" as const,
  title: "Find keyword weak spots",
  description: `Requires API write scope. Paid check of today's Google top 10 for up to ${WEAK_SPOT_MAX_KEYWORDS} keywords on the project's DataForSEO connection; no other provider supports it. Returns every ranking site with its DataForSEO domain rank (0 to 1000). A site is weak when its domain rank is under ${DEFAULT_WEAK_SPOT_THRESHOLD}: a small site already ranks there, so the keyword is easier to win. 0 means no known links and counts as weak. Null means the rank is unknown and is never weak, and a null weak_spots means the keyword was not checked. The project's own site never counts. When cost matters, call with estimate_only first for a free dry run, then use max_cost_cents as a best-effort request guard. Checks are stored for 7 days and shared with the API and UI. 0 = cached result only; a keyword without a check from the last 7 days returns cost_limit_exceeded with estimated_cost_cents before provider calls, holds or attempts.`,
  annotations: { destructiveHint: false, openWorldHint: true, readOnlyHint: false },
  execution: { taskSupport: "forbidden" },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      connection_id: {
        ...mcpPublicIdSchema("conn"),
        description: "DataForSEO connection to use. Defaults to the first eligible connection.",
      },
      estimate_only: {
        description: "Return a free cost estimate without calling the provider or spending budget.",
        type: "boolean",
      },
      fresh: {
        description: "Buy new Google results even when a check from the last 7 days is stored.",
        type: "boolean",
      },
      keywords: {
        description: "Keywords to check, supplied as search phrases.",
        items: { maxLength: 80, minLength: 1, type: "string" },
        maxItems: WEAK_SPOT_MAX_KEYWORDS,
        minItems: 1,
        type: "array",
      },
      location_key: {
        description: primaryLocationKeyDescription(
          "Results are read for its country and language. Defaults to the research market of the project.",
        ),
        maxLength: CANONICAL_KEY_MAX,
        type: "string",
      },
      max_cost_cents: {
        description:
          "Best-effort maximum provider cost for this request, in cents. 0 = cached result only; a keyword without a check from the last 7 days returns cost_limit_exceeded with estimated_cost_cents before provider calls, holds or attempts.",
        minimum: 0,
        type: "integer",
      },
      project_id: {
        ...mcpPublicIdSchema("prj"),
        description:
          "Identifier of the bisibility project to operate on; list_projects returns valid project ids.",
      },
    },
    required: ["keywords", "project_id"],
  },
} satisfies McpToolDefinition;

/** The API ignores unknown fields, so a misspelled `estimate_only` would buy a check. */
export function assertKnownWeakSpotsInput(input: JsonObject) {
  const allowed = Object.keys(keywordWeakSpotsTool.inputSchema.properties);
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key));
  if (unknown.length > 0)
    throw new ApiInputError(
      `Unknown input: ${unknown.join(", ")}. Nothing was checked or charged. Allowed: ${allowed.join(", ")}.`,
    );
}
