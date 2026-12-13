import { describe, expect, it } from "vitest";
import { getOpenApiDocument } from "./openapi";
import { withRequiredBody } from "./openapi-operations";
import { operationSpend } from "./operation-provider-spend";

describe("withRequiredBody", () => {
  it("marks an existing request body as required", () => {
    expect(withRequiredBody({ requestBody: { content: { "application/json": {} } } })).toEqual({
      requestBody: { content: { "application/json": {} }, required: true },
    });
  });

  it("leaves operations without request bodies unchanged", () => {
    const operation = { responses: {} };

    expect(withRequiredBody(operation)).toBe(operation);
  });
});

it("documents activation and subscription refusals where they can occur", () => {
  const document = getOpenApiDocument();
  const operations = Object.values(document.paths).flatMap((path) => Object.values(path));
  for (const value of operations) {
    const operation = value as {
      operationId?: string;
      responses?: Record<string, { description: string; content: object }>;
    };
    if (!operation.operationId || !operation.responses?.["403"]) continue;
    const paid =
      Boolean(operationSpend(operation.operationId)) ||
      ["runSiteAudit", "resumeSiteAuditRun"].includes(operation.operationId);
    const activationSensitive = [
      "getAiSearchPerformance",
      "updatePromptTrackerPrompt",
      "updatePromptTrackerTopic",
      "getModelPlaygroundCatalog",
      "previewModelPlaygroundRun",
    ].includes(operation.operationId);
    const forbidden = JSON.stringify(operation.responses["403"]);
    expect(forbidden.includes("#/components/schemas/SubscriptionRequiredProblem")).toBe(paid);
    expect(forbidden.includes("#/components/schemas/ActivationRequiredProblem")).toBe(
      paid || activationSensitive,
    );
    if (paid) expect(operation.responses["403"].description).toContain("subscription_required");
  }
  expect(document.components.schemas).toHaveProperty("SubscriptionRequiredProblem");
  expect(document.components.schemas).toHaveProperty("ActivationRequiredProblem");
});
