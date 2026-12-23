import { describe, expect, it } from "vitest";
import { getOpenApiDocument } from "./openapi";

type Operation = {
  operationId: string;
  security?: Record<string, string[]>[];
  tags?: string[];
};

function operations() {
  const document = getOpenApiDocument() as unknown as {
    paths: Record<string, Record<string, Operation>>;
  };
  return Object.values(document.paths).flatMap((methods) => Object.values(methods));
}

function appScopes(operationId: string) {
  const operation = operations().find((candidate) => candidate.operationId === operationId);
  return operation?.security?.find((entry) => "AppOAuth" in entry)?.AppOAuth ?? null;
}

describe("app OAuth in the OpenAPI document", () => {
  it("declares the authorization code flow with the app scopes", () => {
    const scheme = (
      getOpenApiDocument().components.securitySchemes as Record<string, Record<string, unknown>>
    ).AppOAuth;
    expect(scheme).toMatchObject({
      flows: {
        authorizationCode: {
          authorizationUrl: "/api/auth/oauth2/authorize",
          refreshUrl: "/api/auth/oauth2/token",
          scopes: {
            "api:assistant": expect.any(String),
            "api:read": expect.any(String),
            "api:write": expect.any(String),
          },
          tokenUrl: "/api/auth/oauth2/token",
        },
      },
      type: "oauth2",
    });
  });

  it("maps app scopes, including deletion, without granting token administration", () => {
    expect(appScopes("getMe")).toEqual(["api:read"]);
    expect(appScopes("createProject")).toEqual(["api:write"]);
    expect(appScopes("deleteMe")).toEqual(["api:write"]);
    for (const operationId of [
      "getDomainVerification",
      "issueDomainVerification",
      "checkDomainVerification",
    ])
      expect(appScopes(operationId)).toEqual(["api:write"]);
    expect(appScopes("createPersonalAccessToken")).toBeNull();
    expect(appScopes("createApiKey")).toBeNull();
    for (const operation of operations()) {
      const security = operation.security ?? [];
      const app = security.some((entry) => "AppOAuth" in entry);
      // The assistant is the one part of the API that no personal token or project key may use.
      const assistant = operation.tags?.includes("assistant") ?? false;
      if (app) expect(security.some((entry) => "PersonalAccessToken" in entry)).toBe(!assistant);
    }
  });

  it("asks for the assistant scope, and for write where the operation writes", () => {
    expect(appScopes("getAssistantConfig")).toEqual(["api:read", "api:assistant"]);
    expect(appScopes("setAssistantFunding")).toEqual(["api:write", "api:assistant"]);
    const assistant = operations().filter((operation) => operation.tags?.includes("assistant"));
    expect(assistant.length).toBeGreaterThan(5);
    for (const operation of assistant) {
      expect(operation.security).toHaveLength(1);
      expect(appScopes(operation.operationId ?? "")).toContain("api:assistant");
    }
  });
});
