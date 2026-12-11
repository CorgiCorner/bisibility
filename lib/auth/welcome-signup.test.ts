import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleCreatedUser,
  sendCloudWelcomeSequence,
  signupMethodFromContext,
  wakeCloudWelcomeSequenceWorker,
} from "./welcome-signup";

const mocks = vi.hoisted(() => ({
  classifyCreatedAccount: vi.fn(),
  onUserCreated: vi.fn(),
  publishWorkerIntent: vi.fn(),
  readConsentFromCookies: vi.fn(),
  trackServerEvent: vi.fn(),
}));

vi.mock("@/lib/auth/account-classification-extension", () => ({
  classifyCreatedAccount: mocks.classifyCreatedAccount,
}));

vi.mock("./signup-extension", () => ({
  onUserCreated: mocks.onUserCreated,
}));

vi.mock("@/lib/analytics/server", () => ({
  readConsentFromCookies: mocks.readConsentFromCookies,
  trackServerEvent: mocks.trackServerEvent,
}));

vi.mock("@/lib/worker-intents/realtime", () => ({
  publishWorkerIntent: mocks.publishWorkerIntent,
}));

const user = { email: "ada@example.com", id: "user_1", name: "Ada" };

describe("signup welcome sequence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.onUserCreated.mockResolvedValue({ channel: "organic" });
    mocks.publishWorkerIntent.mockResolvedValue({ mode: "redis", ok: true });
    mocks.readConsentFromCookies.mockResolvedValue({
      analytics: true,
      decidedAt: 1,
      replay: false,
      status: "decided",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("adds a durable intent to the Cloud user create payload", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "cloud");

    const result = await sendCloudWelcomeSequence(user);

    expect(result).toEqual({
      data: { ...user, welcomeFollowupRequestedAt: expect.any(Date) },
    });
    expect(mocks.publishWorkerIntent).not.toHaveBeenCalled();
  });

  it("does nothing for self-hosted signups", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "self-host");

    await expect(sendCloudWelcomeSequence(user)).resolves.toBeUndefined();

    expect(mocks.publishWorkerIntent).not.toHaveBeenCalled();
  });

  it("wakes the worker without extending the transaction hook", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "cloud");
    mocks.publishWorkerIntent.mockImplementation(() => new Promise(() => undefined));

    await expect(wakeCloudWelcomeSequenceWorker()).resolves.toBeUndefined();
    expect(mocks.publishWorkerIntent).toHaveBeenCalledWith("welcome_followup");
  });

  it("falls back to polling when the wake publish fails", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "cloud");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.publishWorkerIntent.mockResolvedValue({ mode: "redis", ok: false });

    await wakeCloudWelcomeSequenceWorker();

    await vi.waitFor(() => expect(console.error).toHaveBeenCalledOnce());
  });

  it("keeps the signup hook free from engine clients", () => {
    const source = readFileSync("lib/auth/welcome-signup.ts", "utf8");

    expect(source).not.toMatch(/lib\/temporal\/.+-client/);
  });

  it("emits a consented signup event from the request-scoped auth hook", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "self-host");

    await handleCreatedUser({ id: "user_1" }, { path: "/sign-in/email-otp" });

    expect(mocks.classifyCreatedAccount).toHaveBeenCalledWith("user_1");
    expect(mocks.readConsentFromCookies).toHaveBeenCalledOnce();
    expect(mocks.trackServerEvent).toHaveBeenCalledWith("user_signed_up", {
      consent: { analytics: true, decidedAt: 1, replay: false, status: "decided" },
      userId: "user_1",
      properties: { method: "otp", channel: "organic" },
    });
  });

  it("does not emit a signup event without a recognized analytics method", async () => {
    await handleCreatedUser({ id: "new_account" }, null);
    expect(mocks.trackServerEvent).not.toHaveBeenCalled();
  });

  it("carries first-touch acquisition categories to user_signed_up when consent is granted", async () => {
    mocks.onUserCreated.mockResolvedValue({
      channel: "paid",
      firstTouch: {
        source: "example_source",
        medium: "example_medium",
        campaign: "example_campaign",
      },
    });

    await handleCreatedUser({ id: "user_paid" }, { path: "/sign-in/email-otp" });

    expect(mocks.trackServerEvent).toHaveBeenCalledWith("user_signed_up", {
      consent: { analytics: true, decidedAt: 1, replay: false, status: "decided" },
      userId: "user_paid",
      properties: {
        method: "otp",
        channel: "paid",
        source: "example_source",
        medium: "example_medium",
        campaign: "example_campaign",
      },
    });
  });

  it("omits first-touch categories when analytics consent is refused or pending", async () => {
    mocks.onUserCreated.mockResolvedValue({
      channel: "paid",
      firstTouch: {
        source: "example_source",
        medium: "example_medium",
        campaign: "example_campaign",
      },
    });

    mocks.readConsentFromCookies.mockResolvedValueOnce({
      analytics: false,
      decidedAt: 1,
      replay: false,
      status: "decided",
    });
    await handleCreatedUser({ id: "user_no_consent" }, { path: "/sign-in/email-otp" });

    expect(mocks.trackServerEvent).toHaveBeenLastCalledWith("user_signed_up", {
      consent: { analytics: false, decidedAt: 1, replay: false, status: "decided" },
      userId: "user_no_consent",
      properties: { method: "otp", channel: "paid" },
    });

    mocks.readConsentFromCookies.mockResolvedValueOnce({
      analytics: false,
      decidedAt: null,
      replay: false,
      status: "pending",
    });
    await handleCreatedUser({ id: "user_pending_consent" }, { path: "/sign-in/email-otp" });

    expect(mocks.trackServerEvent).toHaveBeenLastCalledWith("user_signed_up", {
      consent: { analytics: false, decidedAt: null, replay: false, status: "pending" },
      userId: "user_pending_consent",
      properties: { method: "otp", channel: "paid" },
    });
  });

  it("derives only supported signup methods from auth request context", () => {
    expect(signupMethodFromContext({ params: { id: "github" }, path: "/callback/github" })).toBe(
      "github",
    );
    expect(signupMethodFromContext({ path: "/callback/google" })).toBe("google");
    expect(signupMethodFromContext({ path: "/ios/apple" })).toBe("apple");
    expect(signupMethodFromContext({ path: "/sign-up/email" })).toBeNull();
  });
});
