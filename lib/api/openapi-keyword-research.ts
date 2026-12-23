import type { schemas } from "./openapi-components";
import { withCreditsExhausted, withRequiredBody } from "./openapi-operations";
import { problemResponse } from "./openapi-problem";
import { closedEnum, usdCents } from "./openapi-sdk-schema";

type Bearer = (
  summary: string,
  operationId: string,
  schema: object,
  requestSchema?: object,
  parameters?: object[],
) => object;

function withUnprocessable(operation: object) {
  const responses = (operation as { responses: Record<string, object> }).responses;
  return {
    ...operation,
    responses: {
      ...responses,
      "422": problemResponse("Unsupported provider location or provider reauthorization required"),
      "409": problemResponse(
        "Payment quote expired or changed; review a new quote before retrying",
      ),
    },
  };
}

function withProviderFailure(operation: object) {
  const { responses } = operation as { responses: Record<string, object> };
  return {
    ...operation,
    responses: { ...responses, "502": problemResponse("The provider request failed") },
  };
}

export function keywordResearchPaths(input: {
  bearer: Bearer;
  ref: (name: keyof typeof schemas) => object;
}) {
  return {
    "/projects/{project_id}/keyword-metrics": {
      post: withCreditsExhausted(
        withUnprocessable(
          withRequiredBody(
            input.bearer(
              "Get or estimate metrics for up to 700 keywords. Requires write scope.",
              "getKeywordMetrics",
              input.ref("KeywordMetricsResponse"),
              input.ref("KeywordMetricsRequest"),
              [{ $ref: "#/components/parameters/IdempotencyKey" }],
            ),
          ),
        ),
      ),
    },
    "/projects/{project_id}/keyword-weak-spots": {
      post: withCreditsExhausted(
        withProviderFailure(
          withUnprocessable(
            withRequiredBody(
              input.bearer(
                "Find or estimate weak spots in today's Google top 10 for up to 100 keywords. Requires write scope.",
                "findKeywordWeakSpots",
                input.ref("KeywordWeakSpotsResponse"),
                input.ref("KeywordWeakSpotsRequest"),
                [{ $ref: "#/components/parameters/IdempotencyKey" }],
              ),
            ),
          ),
        ),
      ),
    },
    "/projects/{project_id}/keyword-research": {
      get: withCreditsExhausted(
        withUnprocessable(
          input.bearer(
            "Research or estimate keywords from one seed. Requires write scope.",
            "researchKeywords",
            input.ref("KeywordResearchResponse"),
            undefined,
            [
              {
                in: "query",
                name: "require_payment",
                schema: { type: "boolean" },
                description: "Require accepted consent before a fresh paid request.",
              },
              {
                in: "query",
                name: "payment_option_id",
                schema: { type: "string", minLength: 1, maxLength: 120 },
                description: "Concrete server-selected payment option from an estimate.",
              },
              {
                in: "query",
                name: "payment_quote_token",
                schema: { type: "string", minLength: 1, maxLength: 12000 },
                description:
                  "Accept this exact server payment quote. Changed or expired consent returns409; it never authorizes a different payer.",
              },
              {
                in: "query",
                name: "seed",
                required: true,
                schema: { maxLength: 80, minLength: 1, type: "string" },
              },
              {
                in: "query",
                name: "mode",
                schema: {
                  default: "auto",
                  enum: ["auto", "related", "suggestions", "ideas"],
                  type: "string",
                  ...closedEnum("KeywordResearchMode"),
                },
              },
              {
                in: "query",
                name: "result_limit",
                schema: {
                  default: 100,
                  enum: [100, 300, 500],
                  type: "integer",
                  ...closedEnum("KeywordResearchResultLimit"),
                },
              },
              {
                in: "query",
                name: "connection_id",
                schema: { pattern: "^conn_[a-z][a-z0-9]{23}$", type: "string" },
              },
              {
                description: "Use clickstream-refined volume metrics. Provider cost is doubled.",
                in: "query",
                name: "include_clickstream",
                schema: { default: false, type: "boolean" },
              },
              { in: "query", name: "fresh", schema: { default: false, type: "boolean" } },
              {
                description: "Return a free cache-aware provider cost estimate without a lookup.",
                in: "query",
                name: "estimate_only",
                schema: { default: false, type: "boolean" },
              },
              {
                description:
                  "Best-effort maximum provider cost for this request, in cents. 0 = cached result only; a cache miss returns cost_limit_exceeded with estimated_cost_cents before paid work.",
                in: "query",
                name: "max_cost_cents",
                schema: { minimum: 0, type: "integer", ...usdCents },
              },
            ],
          ),
        ),
      ),
    },
  };
}
