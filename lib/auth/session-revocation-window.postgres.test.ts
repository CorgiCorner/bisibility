import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sent = vi.hoisted(() => [] as { email: string; otp: string; type: string }[]);
const request = vi.hoisted(() => ({ cookie: "" }));
vi.hoisted(() => {
  process.env.BETTER_AUTH_URL = "https://auth.example.com";
});
vi.mock("@/lib/auth/otp-email", () => ({
  sendOtpEmail: vi.fn(async (data: { email: string; otp: string; type: string }) => {
    sent.push(data);
  }),
}));
vi.mock("@/lib/email/email-changed-notice", () => ({ sendEmailChangedNotice: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ delete() {}, get: () => undefined, getAll: () => [], set() {} })),
  headers: vi.fn(
    async () =>
      new Headers({
        cookie: request.cookie,
        host: "auth.example.com",
        origin: "https://auth.example.com",
      }),
  ),
}));
vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
  updateTag: vi.fn(),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

import { POST } from "@/app/api/auth/[...all]/route";
import { revokeSession, signOutEverywhere, updateProfileName } from "@/lib/actions/account";
import {
  confirmAccountEmailChange,
  requestAccountEmailChange,
  requestAccountEmailChangeCode,
} from "@/lib/actions/account-email";
import { issuePersonalTokenAction } from "@/lib/actions/personalToken";
import { auth } from "@/lib/auth/auth";
import { enforceActiveSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";

const ORIGIN = "https://auth.example.com";
const users: string[] = [];
type Jar = Map<string, string>;

function absorb(jar: Jar, response: Response) {
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const index = pair.indexOf("=");
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    const expired = attributes.some((part) => part.trim().toLowerCase() === "max-age=0");
    if (!value || expired) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader(jar: Jar) {
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function call(path: string, body: unknown) {
  const response = await POST(
    new Request(`${ORIGIN}/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin: ORIGIN },
      method: "POST",
    }),
  );
  return response;
}

function lastOtp(email: string, type: string) {
  const hit = [...sent].reverse().find((entry) => entry.email === email && entry.type === type);
  if (!hit) throw new Error(`no ${type} code for ${email}`);
  return hit.otp;
}

async function createUser() {
  const id = randomUUID();
  const email = `revoked-${id}@example.com`;
  await prisma.user.create({
    data: { email, emailVerified: true, id, name: "Account owner", publicId: makePublicId("usr") },
  });
  users.push(id);
  return { email, id };
}

async function signIn(email: string): Promise<Jar> {
  expect((await call("/email-otp/send-verification-otp", { email, type: "sign-in" })).status).toBe(
    200,
  );
  const response = await call("/sign-in/email-otp", { email, otp: lastOtp(email, "sign-in") });
  expect(response.status).toBe(200);
  const jar: Jar = new Map();
  absorb(jar, response);
  // The signed cache cookie is what kept a revoked session alive for up to 60 seconds.
  expect([...jar.keys()].some((name) => name.includes("session_data"))).toBe(true);
  return jar;
}

function cachedSession(jar: Jar) {
  return auth.api.getSession({ headers: new Headers({ cookie: cookieHeader(jar) }) });
}

async function appSession(jar: Jar) {
  return enforceActiveSession(await cachedSession(jar));
}

/** The revoked session still holds a valid cache cookie, yet nothing it asks for is honoured. */
async function expectRevokedAtOnce(revoked: Jar, userId: string) {
  expect(await cachedSession(revoked)).not.toBeNull();
  expect(await appSession(revoked)).toBeNull();

  request.cookie = cookieHeader(revoked);
  // Next's real redirect throws a digest naming the target; nothing after it runs.
  const toLogin = { digest: expect.stringMatching(/^NEXT_REDIRECT;\w+;\/login;/) };
  await expect(
    issuePersonalTokenAction({ name: "minted-after-revocation", scope: "write" }),
  ).rejects.toMatchObject(toLogin);
  await expect(updateProfileName({ name: "written-after-revocation" })).rejects.toMatchObject(
    toLogin,
  );

  expect(await prisma.personalAccessToken.count({ where: { userId } })).toBe(0);
  const stored = await prisma.user.findUnique({ select: { name: true }, where: { id: userId } });
  expect(stored?.name).toBe("Account owner");
}

afterAll(async () => {
  await prisma.personalAccessToken.deleteMany({ where: { userId: { in: users } } });
  await prisma.session.deleteMany({ where: { userId: { in: users } } });
  await prisma.account.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe("session revocation inside the cookie cache window", () => {
  it("ends the other sessions at once after sign out everywhere", async () => {
    const user = await createUser();
    const current = await signIn(user.email);
    const other = await signIn(user.email);
    expect(await appSession(other)).not.toBeNull();

    request.cookie = cookieHeader(current);
    expect((await signOutEverywhere()).revokedCount).toBe(1);

    await expectRevokedAtOnce(other, user.id);
    expect(await appSession(current)).not.toBeNull();
  });

  it("ends a single revoked session at once", async () => {
    const user = await createUser();
    const current = await signIn(user.email);
    const other = await signIn(user.email);
    const otherId = (await appSession(other))?.session.id;
    const target = await prisma.session.findUniqueOrThrow({
      select: { publicId: true },
      where: { id: otherId },
    });

    request.cookie = cookieHeader(current);
    await revokeSession({ sessionId: target.publicId });

    await expectRevokedAtOnce(other, user.id);
    expect(await appSession(current)).not.toBeNull();
  });

  it("ends the other sessions at once after an email change", async () => {
    const user = await createUser();
    const newEmail = `revoked-new-${randomUUID()}@example.com`;
    const current = await signIn(user.email);
    const other = await signIn(user.email);

    request.cookie = cookieHeader(current);
    await requestAccountEmailChangeCode();
    await requestAccountEmailChange({
      currentCode: lastOtp(user.email, "email-verification"),
      newEmail,
    });
    const changed = await confirmAccountEmailChange({
      code: lastOtp(newEmail, "change-email"),
      newEmail,
    });
    expect(changed.status).toBe("changed");

    await expectRevokedAtOnce(other, user.id);
  });
});

describe("password routes", () => {
  it("are unreachable and never create a password account", async () => {
    const user = await createUser();
    const statuses = {
      changePassword: (
        await call("/change-password", { currentPassword: "x", newPassword: "Pass-12345678" })
      ).status,
      genericResetCode: (
        await call("/email-otp/send-verification-otp", {
          email: user.email,
          type: "forget-password",
        })
      ).status,
      legacyResetCode: (await call("/forget-password/email-otp", { email: user.email })).status,
      requestReset: (await call("/request-password-reset", { email: user.email })).status,
      resetCode: (await call("/email-otp/request-password-reset", { email: user.email })).status,
      resetPassword: (await call("/reset-password", { newPassword: "Pass-12345678", token: "x" }))
        .status,
      resetWithCode: (
        await call("/email-otp/reset-password", {
          email: user.email,
          otp: "000000",
          password: "Pass-12345678",
        })
      ).status,
    };

    expect(statuses).toEqual(Object.fromEntries(Object.keys(statuses).map((key) => [key, 404])));
    expect(sent.some((entry) => entry.type === "forget-password")).toBe(false);
    expect(
      await prisma.account.count({ where: { providerId: "credential", userId: user.id } }),
    ).toBe(0);
    // Code sign-in shares the route that now refuses reset codes.
    expect(await appSession(await signIn(user.email))).not.toBeNull();
  });
});
