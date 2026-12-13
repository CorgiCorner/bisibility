import { problemResponse } from "./openapi-problem";
import { sdkName, taggedUnion } from "./openapi-sdk-schema";
import { operationSpend } from "./operation-provider-spend";

function hasRequestBody(operation: object): operation is object & { requestBody: object } {
  return (
    "requestBody" in operation &&
    operation.requestBody !== null &&
    typeof operation.requestBody === "object"
  );
}

export function withRequiredBody<T extends object>(operation: T) {
  if (!hasRequestBody(operation)) {
    return operation;
  }

  return {
    ...operation,
    requestBody: { ...operation.requestBody, required: true },
  };
}

export const BYOK_REQUIRED_RESPONSE =
  "`byok_required`: the account runs paid provider work only on its own provider keys and none serves this request";

/** Paid provider operations can also refuse an account that must use its own provider keys. */
function withByokRequired(responses: Record<string, object>) {
  const forbidden = responses["403"] as { description?: string } | undefined;
  return {
    content: {
      "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } },
    },
    ...forbidden,
    description: forbidden?.description
      ? `${forbidden.description}, or ${BYOK_REQUIRED_RESPONSE}`
      : `Forbidden, or ${BYOK_REQUIRED_RESPONSE}`,
  };
}

export function withCreditsExhausted<T extends object>(operation: T) {
  const responses = (operation as { responses: Record<string, object> }).responses;
  return {
    ...operation,
    responses: {
      ...responses,
      "403": withByokRequired(responses),
      "402": problemResponse("Deployment credits exhausted for a paid provider request"),
    },
  };
}

/** Free operations that can still refuse with activation_required before a provider request. */
const activationSensitiveStorageOperations = new Set([
  "updatePromptTrackerPrompt",
  "updatePromptTrackerTopic",
  "getAiSearchPerformance",
  "getModelPlaygroundCatalog",
  "previewModelPlaygroundRun",
]);

/** Publish access refusals without coupling them to provider cost amounts. */
export function withOperationAccessProblems<T extends { paths: Record<string, unknown> }>(
  document: T,
): T {
  const paths = Object.fromEntries(
    Object.entries(document.paths).map(([path, methods]) => [
      path,
      Object.fromEntries(
        Object.entries(methods as Record<string, unknown>).map(([method, value]) => {
          const operation = value as {
            operationId?: string;
            responses?: Record<string, { description?: string }>;
          };
          if (!operation?.operationId) return [method, value];
          const paid =
            Boolean(operationSpend(operation.operationId)) ||
            operation.operationId === "runSiteAudit" ||
            operation.operationId === "resumeSiteAuditRun";
          if (!paid && !activationSensitiveStorageOperations.has(operation.operationId))
            return [method, value];
          const forbidden = operation.responses?.["403"];
          const ladderForbidden = "Forbidden; capacity denials use plan_limit_reached";
          const prior = (forbidden?.description ?? "Forbidden").replace(
            ladderForbidden,
            "Forbidden",
          );
          const activation = `${prior}, or activation_required: activate a paid plan`;
          const genericProblem = { $ref: "#/components/schemas/Problem" };
          const activationProblem = { $ref: "#/components/schemas/ActivationRequiredProblem" };
          return [
            method,
            {
              ...operation,
              responses: {
                ...operation.responses,
                "403": paid
                  ? problemResponse(
                      `${activation}, or subscription_required: paid access is required for this operation`,
                      {
                        anyOf: [
                          activationProblem,
                          { $ref: "#/components/schemas/SubscriptionRequiredProblem" },
                          genericProblem,
                        ],
                        ...sdkName("PaidOperationForbiddenProblem"),
                        ...taggedUnion("type", [
                          "activationRequired",
                          "subscriptionRequired",
                          "problem",
                        ]),
                      },
                    )
                  : problemResponse(activation, {
                      anyOf: [activationProblem, genericProblem],
                      ...sdkName("ActivationForbiddenProblem"),
                      ...taggedUnion("type", ["activationRequired", "problem"]),
                    }),
              },
            },
          ];
        }),
      ),
    ]),
  );
  return { ...document, paths };
}
