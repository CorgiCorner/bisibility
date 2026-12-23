// @vitest-environment node
import { oauthProvider } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateMcpOAuthRequest } from "./oauth-auth";

const issuer = "https://auth.example.com";
const resource = "https://resource.example.com/api/mcp";
const mocks = vi.hoisted(() => ({ auth: undefined as unknown, userFindUnique: vi.fn() }));
vi.mock("@/lib/auth/auth", () => ({
  // Resolved per call, so every test verifies against its own signing keys.
  auth: {
    get $context() {
      return (mocks.auth as { $context: unknown }).$context;
    },
  },
  AUTH_URL: "https://auth.example.com",
  AUTH_URL_CONFIGURED: true,
  MCP_RESOURCE_URL: "https://resource.example.com/api/mcp",
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { user: { findUnique: mocks.userFindUnique } },
}));
vi.mock("@/lib/queries/oauth-consent", () => ({
  getOAuthClientScopePolicy: async () => ({
    name: "Example",
    redirectUris: ["https://callback.example.com/return"],
  }),
}));

function createAuthServer() {
  const auth = betterAuth({
    baseURL: issuer,
    secret: "test-only-mcp-token-secret-at-least-32-characters",
    plugins: [
      jwt({ jwt: { issuer, audience: issuer } }),
      oauthProvider({
        loginPage: "/login",
        consentPage: "/oauth/consent",
        scopes: ["openid", "read"],
        resources: [resource],
      }),
    ],
  });
  mocks.auth = auth;
  return auth;
}

async function accessToken(auth: ReturnType<typeof createAuthServer>, audience = resource) {
  const { token } = await auth.api.signJWT({
    body: {
      payload: { aud: audience, azp: "example-client", scope: "openid read", sub: "user_1" },
    },
  });
  return token;
}

function mcpRequest(token: string) {
  return new Request(resource, {
    headers: { authorization: `Bearer ${token}` },
    method: "POST",
  });
}

describe("MCP OAuth signing keys", () => {
  const fetchMock = vi.fn(() => new Promise<Response>(() => undefined));

  beforeEach(() => {
    // The server's own JWKS endpoint never answers, as when it is still cold starting.
    vi.stubGlobal("fetch", fetchMock);
    mocks.userFindUnique.mockResolvedValue({
      deactivatedAt: null,
      email: "owner@example.com",
      id: "user_1",
      memberships: [],
      name: "Owner",
      publicId: "usr_a00000000000000000000000",
      role: "user",
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("verifies a signed token without an HTTP request to its own JWKS endpoint", async () => {
    const auth = createAuthServer();
    const result = await authenticateMcpOAuthRequest(mcpRequest(await accessToken(auth)));

    expect(result).toMatchObject({
      auth: { oauthClientId: "example-client", token: { scopes: ["read"], userId: "user_1" } },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a token issued for another audience", async () => {
    const auth = createAuthServer();
    const token = await accessToken(auth, "https://other.example.com/api/mcp");
    const result = await authenticateMcpOAuthRequest(mcpRequest(token));

    expect(result).toMatchObject({ response: expect.objectContaining({ status: 401 }) });
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("rejects a token signed by another server's key", async () => {
    const token = await accessToken(createAuthServer());
    createAuthServer();
    const result = await authenticateMcpOAuthRequest(mcpRequest(token));

    expect(result).toMatchObject({ response: expect.objectContaining({ status: 401 }) });
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("returns a safe unavailable response when the signing keys cannot be read", async () => {
    const auth = createAuthServer();
    const token = await accessToken(auth);
    const { adapter } = await auth.$context;
    vi.spyOn(adapter, "findMany").mockRejectedValue(new Error("private database address"));

    const result = await authenticateMcpOAuthRequest(mcpRequest(token));
    if (!("response" in result)) throw new Error("Expected the rejected OAuth result.");

    expect(result.response.status).toBe(503);
    expect(result.response.headers.get("www-authenticate")).toBeNull();
    expect(await result.response.json()).toMatchObject({
      detail:
        "OAuth token verification is unavailable. Check the authentication server configuration and availability.",
    });
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });
});
