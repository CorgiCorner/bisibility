import { createHash, randomBytes, randomUUID } from "node:crypto";
import { serializeSignedCookie } from "better-call";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  process.env.BETTER_AUTH_URL = "https://auth.example.com";
});

import { auth, MCP_RESOURCE_URL } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";

const ORIGIN = "https://auth.example.com";
const REDIRECT = "https://callback.example.com/return";
const OTHER_RESOURCE = "https://other.example.com/api/mcp";
const SCOPES = ["openid", "offline_access"];
const users: string[] = [];
const clients: string[] = [];

function digest(raw: string) {
  return createHash("sha256").update(raw).digest("base64url");
}

async function user() {
  const id = `legacy-oauth-user-${randomUUID()}`;
  await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      id,
      name: "Legacy",
      publicId: makePublicId("usr"),
    },
  });
  users.push(id);
  return id;
}

/** A dynamic client as 1.6 left it: no client-resource row. */
async function legacyClient() {
  const clientId = `legacy-${randomUUID()}`;
  await prisma.oauthClient.create({
    data: {
      clientId,
      contacts: [],
      grantTypes: ["authorization_code", "refresh_token"],
      postLogoutRedirectUris: [],
      public: true,
      redirectUris: [REDIRECT],
      requirePKCE: true,
      responseTypes: ["code"],
      scopes: SCOPES,
      tokenEndpointAuthMethod: "none",
    },
  });
  clients.push(clientId);
  return clientId;
}

/** Refresh token and consent as the additive migration leaves rows the old server wrote. */
async function legacyGrant(userId: string, clientId: string) {
  const raw = randomBytes(24).toString("base64url");
  await prisma.oauthRefreshToken.create({
    data: {
      clientId,
      expiresAt: new Date(Date.now() + 86_400_000),
      scopes: SCOPES,
      token: digest(raw),
      userId,
    },
  });
  await prisma.oauthConsent.create({
    data: { clientId, scopes: SCOPES, userId },
  });
  return raw;
}

async function sessionCookie(userId: string) {
  const token = randomBytes(24).toString("base64url");
  await prisma.session.create({
    data: {
      expiresAt: new Date(Date.now() + 86_400_000),
      publicId: makePublicId("sid"),
      token,
      userId,
    },
  });
  const context = await auth.$context;
  const signed = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    token,
    context.secret,
  );
  return signed.split(";")[0] ?? "";
}

async function tokenEndpoint(fields: Record<string, string>) {
  const response = await auth.handler(
    new Request(`${ORIGIN}/api/auth/oauth2/token`, {
      body: new URLSearchParams(fields),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      method: "POST",
    }),
  );
  return { body: await response.json().catch(() => ({})), status: response.status };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.oauthClient.deleteMany({ where: { clientId: { in: clients } } });
  await prisma.$disconnect();
});

describe.skipIf(!process.env.PROVIDER_UI_TEST_DATABASE_URL)(
  "pre-upgrade OAuth clients keep the one audience",
  () => {
    it("authorizes, exchanges, and refreshes a 1.6 client with the configured resource", async () => {
      const userId = await user();
      const clientId = await legacyClient();
      const refreshToken = await legacyGrant(userId, clientId);
      const stored = await prisma.oauthRefreshToken.findFirst({
        select: { resources: true },
        where: { clientId },
      });
      const consent = await prisma.oauthConsent.findFirst({
        select: { resources: true },
        where: { clientId },
      });
      expect(stored?.resources).toBeNull();
      expect(consent?.resources).toBeNull();
      expect(await prisma.oauthClientResource.count({ where: { clientId } })).toBe(0);

      const refreshed = await tokenEndpoint({
        client_id: clientId,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        resource: MCP_RESOURCE_URL,
      });
      expect({
        error: (refreshed.body as { error?: string }).error,
        status: refreshed.status,
      }).toEqual({ error: undefined, status: 200 });
      expect(
        String((refreshed.body as { access_token?: string }).access_token).split("."),
      ).toHaveLength(3);

      const verifier = "c".repeat(64);
      const query = new URLSearchParams({
        client_id: clientId,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        redirect_uri: REDIRECT,
        resource: MCP_RESOURCE_URL,
        response_type: "code",
        scope: SCOPES.join(" "),
      });
      const authorization = await auth.handler(
        new Request(`${ORIGIN}/api/auth/oauth2/authorize?${query}`, {
          headers: { cookie: await sessionCookie(userId) },
        }),
      );
      expect(authorization.status).not.toBe(400);
      const location = authorization.headers.get("location") ?? "";
      expect(location).not.toContain("invalid_target");
      const consentUrl = new URL(location, ORIGIN);
      expect(consentUrl.pathname).toBe("/oauth/consent");

      const consentResponse = await auth.handler(
        new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
          body: JSON.stringify({
            accept: true,
            oauth_query: consentUrl.search.slice(1),
            scope: SCOPES.join(" "),
          }),
          headers: {
            cookie: await sessionCookie(userId),
            "content-type": "application/json",
            origin: ORIGIN,
          },
          method: "POST",
        }),
      );
      expect(consentResponse.status).toBe(200);
      const consented = (await consentResponse.json()) as { url?: string };
      const code = new URL(consented.url ?? "").searchParams.get("code");
      expect(code).toEqual(expect.any(String));

      const exchanged = await tokenEndpoint({
        client_id: clientId,
        code: code ?? "",
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: REDIRECT,
        resource: MCP_RESOURCE_URL,
      });
      expect(exchanged.status).toBe(200);
      expect(
        String((exchanged.body as { access_token?: string }).access_token).split("."),
      ).toHaveLength(3);
      expect(
        await prisma.oauthClientResource.findMany({
          select: { resourceId: true },
          where: { clientId },
        }),
      ).toEqual([{ resourceId: MCP_RESOURCE_URL }]);
    });

    it("does not let that client obtain a second audience", async () => {
      const userId = await user();
      const clientId = await legacyClient();
      const refreshToken = await legacyGrant(userId, clientId);
      const refused = await tokenEndpoint({
        client_id: clientId,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        resource: OTHER_RESOURCE,
      });
      expect(refused.status).toBe(400);
      expect(refused.body).toMatchObject({ error: "invalid_target" });
      expect(
        await prisma.oauthClientResource.findMany({
          select: { resourceId: true },
          where: { clientId },
        }),
      ).toEqual([{ resourceId: MCP_RESOURCE_URL }]);
    });
  },
);
