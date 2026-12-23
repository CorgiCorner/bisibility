import { randomUUID } from "node:crypto";
import { iosOAuthClientCreateData } from "@/lib/auth/ios-oauth-client";
import { IOS_OAUTH_CLIENT_ID } from "@/lib/auth/oauth-policy";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id";
import { assertDefaultsAuthority } from "@/lib/measurement-settings/host/defaults-authority";
import { assertHistoryExportCredential } from "@/lib/rank-history/export-authority";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { revokeUserConnectedApp } from "./connected-apps";

vi.mock("server-only", () => ({}));

const HOUR = 3_600_000;
const project = { id: "project", publicId: "prj_abcdefghijklmnopqrstuvwx" };
let userId = "";

beforeAll(async () => {
  await prisma.oauthClient.upsert({
    create: iosOAuthClientCreateData("https://auth.example.com"),
    update: { disabled: false },
    where: { clientId: IOS_OAUTH_CLIENT_ID },
  });
});
beforeEach(async () => {
  const email = `${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: { email, name: "App user", publicId: makePublicId("usr") },
  });
  userId = user.id;
});
afterEach(() => prisma.user.delete({ where: { id: userId } }));

const signIn = (scopes: string[], expiresAt = new Date(Date.now() + HOUR)) =>
  prisma.oauthRefreshToken.create({
    data: { clientId: IOS_OAUTH_CLIENT_ID, expiresAt, scopes, token: randomUUID(), userId },
  });
const credential = { id: IOS_OAUTH_CLIENT_ID, kind: "oauth_client" } as const;
const readHistory = () =>
  prisma.$transaction((tx) =>
    assertHistoryExportCredential(
      tx,
      {
        actor: { id: userId },
        credential,
        credentialId: IOS_OAUTH_CLIENT_ID,
        transport: "personal_token",
      },
      project,
    ),
  );
const saveDefaults = () =>
  prisma.$transaction((tx) =>
    assertDefaultsAuthority(
      tx,
      { actor: { id: userId }, credential },
      project.id,
      "owner",
      true,
      new Date(),
    ),
  );

it("a person signed in with the app reads rank data and saves defaults without a consent row", async () => {
  await signIn(["openid", "api:read", "api:write"]);
  await expect(readHistory()).resolves.toBeUndefined();
  await expect(saveDefaults()).resolves.toEqual(expect.any(String));
});

it("a read-only sign-in reads and does not change defaults", async () => {
  await signIn(["api:read"]);
  await expect(readHistory()).resolves.toBeUndefined();
  await expect(saveDefaults()).rejects.toMatchObject({ code: "forbidden" });
});

it("an expired sign-in and a disconnected app are refused", async () => {
  await signIn(["api:write"], new Date(Date.now() - HOUR));
  await expect(readHistory()).rejects.toMatchObject({ code: "forbidden" });
  await signIn(["api:write"]);
  await expect(readHistory()).resolves.toBeUndefined();
  await revokeUserConnectedApp(userId, IOS_OAUTH_CLIENT_ID, { revokeCreatedTokens: false });
  await expect(readHistory()).rejects.toMatchObject({ code: "forbidden" });
  await expect(saveDefaults()).rejects.toMatchObject({ code: "forbidden" });
});
