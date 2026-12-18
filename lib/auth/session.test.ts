import { redirect } from "@/tests/next-navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  deleteMany: vi.fn(),
  findSession: vi.fn(),
  findUnique: vi.fn(),
  getAuthSession: vi.fn(),
  headers: vi.fn(),
  activity: vi.fn(),
  demoActor: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity/record-extension", () => ({ recordUserActivity: mocks.activity }));
vi.mock("@/lib/auth/auth", () => ({ auth: { api: { getSession: mocks.getAuthSession } } }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    session: { deleteMany: mocks.deleteMany, findFirst: mocks.findSession },
    user: { findUnique: mocks.findUnique },
  },
}));
vi.mock("@/lib/demo/identity", () => ({ loadConfiguredDemoActor: mocks.demoActor }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("next/server", () => ({ connection: mocks.connection }));

import { ACTIVITY_METHOD_HEADER } from "@/lib/activity/request";
import { RETURN_TO_REQUEST_HEADER } from "./return-to";
import {
  enforceActiveSession,
  getSession,
  getSessionReference,
  requireRole,
  requireSession,
} from "./session";
import { isTransientSessionDatabaseError } from "./session-retry";

const session = {
  session: { id: "session_1", userId: "user_1" },
  user: { id: "user_1" },
};

describe("enforceActiveSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.mockResolvedValue(undefined);
    mocks.deleteMany.mockResolvedValue({ count: 1 });
    mocks.headers.mockResolvedValue(new Headers());
    redirect.mockImplementation((destination: string) => {
      throw new Error(`redirect:${destination}`);
    });
  });

  it("records an authenticated app GET as seen without an action", async () => {
    const signedIn = { ...session, user: { ...session.user, email: "user@example.invalid" } };
    mocks.getAuthSession.mockResolvedValueOnce(signedIn);
    mocks.findSession.mockResolvedValueOnce({ user: { deactivatedAt: null } });
    mocks.headers.mockResolvedValue(
      new Headers({
        [RETURN_TO_REQUEST_HEADER]: "/app/projects",
        [ACTIVITY_METHOD_HEADER]: "GET",
      }),
    );
    await expect(getSession()).resolves.toBe(signedIn);
    expect(mocks.activity).toHaveBeenCalledOnce();
    expect(mocks.activity).toHaveBeenCalledWith({
      userId: "user_1",
      email: "user@example.invalid",
      channel: "app",
      interactive: true,
      kind: "seen",
    });
  });

  it("does not infer acted activity from a mutation before role authorization", async () => {
    const signedIn = { ...session, user: { ...session.user, email: "user@example.invalid" } };
    mocks.getAuthSession.mockResolvedValueOnce(signedIn);
    mocks.findSession.mockResolvedValueOnce({ user: { deactivatedAt: null } });
    mocks.findUnique.mockResolvedValueOnce({ role: "viewer" });
    mocks.headers.mockResolvedValue(
      new Headers({
        [RETURN_TO_REQUEST_HEADER]: "/app/projects",
        [ACTIVITY_METHOD_HEADER]: "POST",
        "next-action": "fixture-action",
      }),
    );
    await expect(requireRole("admin")).rejects.toThrow("Requires admin role.");
    expect(mocks.activity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "seen" }),
    );
  });

  it("passes through an active account session", async () => {
    mocks.findSession.mockResolvedValueOnce({ user: { deactivatedAt: null } });

    await expect(enforceActiveSession(session)).resolves.toBe(session);

    expect(mocks.findSession).toHaveBeenCalledExactlyOnceWith({
      select: { user: { select: { deactivatedAt: true } } },
      where: { expiresAt: { gt: expect.any(Date) }, id: "session_1", userId: "user_1" },
    });
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("revalidates the configured editable actor instead of trusting a stale session", async () => {
    vi.stubEnv("DEMO_MODE", "editable");
    vi.stubEnv("DEMO_OWNER_ID", "usr_zyxwvutsrqponmlkjihgfedc");
    vi.stubEnv("DEMO_USER_ID", "usr_abcdefghijklmnopqrstuvwx");
    vi.stubEnv("DEMO_PROJECT_ID", "prj_abcdefghijklmnopqrstuvwx");
    mocks.demoActor.mockResolvedValue({ id: "user_1", kind: "owner" });

    await expect(enforceActiveSession(session)).resolves.toBe(session);
    mocks.demoActor.mockResolvedValue(null);
    await expect(enforceActiveSession(session)).resolves.toBeNull();
    expect(mocks.findSession).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("retries the active-account lookup after a transient database timeout", async () => {
    mocks.findSession
      .mockRejectedValueOnce(new Error("Connection terminated due to connection timeout"))
      .mockResolvedValueOnce({ user: { deactivatedAt: null } });

    await expect(enforceActiveSession(session)).resolves.toBe(session);

    expect(mocks.findSession).toHaveBeenCalledTimes(2);
  });

  it("rejects a cached session and removes persisted sessions when deactivated", async () => {
    mocks.findSession.mockResolvedValueOnce({
      user: { deactivatedAt: new Date("2026-07-18T00:30:00.000Z") },
    });

    await expect(enforceActiveSession(session)).resolves.toBeNull();

    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: {
        user: { is: { deactivatedAt: { not: null } } },
        userId: "user_1",
      },
    });
  });

  it("rejects a cached session whose row was revoked", async () => {
    mocks.findSession.mockResolvedValueOnce(null);

    await expect(enforceActiveSession(session)).resolves.toBeNull();

    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("still fails closed when best-effort cleanup fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.findSession.mockResolvedValueOnce({
      user: { deactivatedAt: new Date("2026-07-18T00:30:00.000Z") },
    });
    mocks.deleteMany.mockRejectedValueOnce(new Error("database unavailable"));

    await expect(enforceActiveSession(session)).resolves.toBeNull();

    expect(consoleError).toHaveBeenCalledWith(
      "[auth] Failed to clean up sessions for a deactivated account.",
    );
    consoleError.mockRestore();
  });

  it("retries a transient Better Auth database timeout before resolving the session", async () => {
    mocks.getAuthSession
      .mockRejectedValueOnce(
        new Error("Failed to get session", {
          cause: new Error("Connection terminated due to connection timeout"),
        }),
      )
      .mockResolvedValueOnce(session);
    mocks.findSession.mockResolvedValueOnce({ user: { deactivatedAt: null } });

    await expect(getSession()).resolves.toBe(session);

    expect(mocks.getAuthSession).toHaveBeenCalledTimes(2);
    expect(mocks.findSession).toHaveBeenCalledOnce();
  });

  it("fails closed without throwing after repeated transient session timeouts", async () => {
    const timeout = new Error("Connection terminated due to connection timeout");
    mocks.getAuthSession.mockRejectedValue(timeout);

    await expect(getSession()).resolves.toBeNull();

    expect(mocks.getAuthSession).toHaveBeenCalledTimes(2);
    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it.each([
    new Error("timeout exceeded when trying to connect"),
    new Error("Failed to get session", {
      cause: new Error("timeout exceeded when trying to connect"),
    }),
  ])("recognizes the actual pool checkout timeout through the error chain", (error) => {
    expect(isTransientSessionDatabaseError(error)).toBe(true);
  });

  it("does not classify an unrelated operation timeout as a session database timeout", () => {
    expect(isTransientSessionDatabaseError(new Error("provider operation timeout exceeded"))).toBe(
      false,
    );
  });

  it("recovers a session after one pool checkout timeout", async () => {
    mocks.getAuthSession
      .mockRejectedValueOnce(
        new Error("Failed to get session", {
          cause: new Error("timeout exceeded when trying to connect"),
        }),
      )
      .mockResolvedValueOnce(session);
    mocks.findSession.mockResolvedValueOnce({ user: { deactivatedAt: null } });

    await expect(getSession()).resolves.toBe(session);
    expect(mocks.getAuthSession).toHaveBeenCalledTimes(2);
    expect(mocks.findSession).toHaveBeenCalledOnce();
  });

  it("fails closed after exactly two pool checkout timeouts", async () => {
    mocks.getAuthSession
      .mockReset()
      .mockRejectedValue(new Error("timeout exceeded when trying to connect"));

    await expect(getSession()).resolves.toBeNull();
    expect(mocks.getAuthSession).toHaveBeenCalledTimes(2);
    expect(mocks.findSession).not.toHaveBeenCalled();
    expect(mocks.deleteMany).not.toHaveBeenCalled();
  });

  it("preserves the established unauthenticated session result", async () => {
    mocks.getAuthSession.mockResolvedValueOnce(null);

    await expect(getSession()).resolves.toBeNull();

    expect(mocks.getAuthSession).toHaveBeenCalledOnce();
    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it("exposes a session reference without treating it as active authorization", async () => {
    mocks.getAuthSession.mockResolvedValueOnce(session);

    await expect(getSessionReference()).resolves.toBe(session);

    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it("does not mask non-transient session failures", async () => {
    mocks.getAuthSession.mockRejectedValueOnce(new Error("Session payload signature is invalid"));

    await expect(getSession()).rejects.toThrow("Session payload signature is invalid");
    expect(mocks.getAuthSession).toHaveBeenCalledOnce();
  });

  it("redirects an unauthenticated request to login with its validated return path", async () => {
    mocks.getAuthSession.mockResolvedValueOnce(null);
    mocks.headers.mockResolvedValue(
      new Headers({ [RETURN_TO_REQUEST_HEADER]: "/app/settings?tab=access" }),
    );

    await expect(requireSession()).rejects.toThrow("redirect:");

    expect(redirect).toHaveBeenCalledWith("/login?next=%2Fapp%2Fsettings%3Ftab%3Daccess");
  });

  it("redirects an unauthenticated request to plain login without a return path", async () => {
    mocks.getAuthSession.mockResolvedValueOnce(null);

    await expect(requireSession()).rejects.toThrow("redirect:");

    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it.each(["https://malicious.example/path", "//malicious.example/path"])(
    "redirects an unauthenticated request to plain login for unsafe return path %s",
    async (returnTo) => {
      mocks.getAuthSession.mockResolvedValueOnce(null);
      mocks.headers.mockResolvedValue(new Headers({ [RETURN_TO_REQUEST_HEADER]: returnTo }));

      await expect(requireSession()).rejects.toThrow("redirect:");

      expect(redirect).toHaveBeenCalledWith("/login");
    },
  );
});
