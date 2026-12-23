import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ decrypt: vi.fn(), findUnique: vi.fn(), hosted: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { providerConnection: { findUnique: mocks.findUnique } },
}));
vi.mock("./hosted-extension", () => ({ hostedPageSpeedAccess: mocks.hosted }));
vi.mock("@/lib/providers/crypto", () => ({ decryptProviderCredentials: mocks.decrypt }));

import { resolvePageSpeedCredentials } from "./credentials";

const now = new Date("2026-12-23T12:00:00Z");
const acquire = vi.fn();
const own = { credentialsEncrypted: "encrypted", enabled: true, status: "connected" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.hosted.mockResolvedValue({ acquire, key: "managed-fixture" });
  mocks.decrypt.mockReturnValue({ apiKey: "own-fixture" });
});

describe("PageSpeed credential selection", () => {
  it("prefers the project's own key", async () => {
    mocks.findUnique.mockResolvedValue(own);
    expect(await resolvePageSpeedCredentials("p1", now)).toEqual({
      key: "own-fixture",
      source: "own",
    });
    expect(mocks.hosted).not.toHaveBeenCalled();
  });

  it.each([
    ["paused", { ...own, enabled: false }],
    ["disconnected by the provider", { ...own, status: "needs_reauth" }],
  ])("never falls back from an own connection that is %s", async (_state, connection) => {
    mocks.findUnique.mockResolvedValue(connection);
    expect(await resolvePageSpeedCredentials("p1", now)).toBeNull();
    expect(mocks.hosted).not.toHaveBeenCalled();
  });

  it("never falls back from an own key that cannot be read", async () => {
    mocks.findUnique.mockResolvedValue(own);
    mocks.decrypt.mockImplementation(() => {
      throw new Error("unreadable");
    });
    expect(await resolvePageSpeedCredentials("p1", now)).toBeNull();
    expect(mocks.hosted).not.toHaveBeenCalled();
  });

  it.each([null, { ...own, credentialsEncrypted: null }])(
    "uses the deployment's access when no own key is stored",
    async (connection) => {
      mocks.findUnique.mockResolvedValue(connection);
      expect(await resolvePageSpeedCredentials("p1", now)).toEqual({
        acquire,
        key: "managed-fixture",
        source: "hosted",
      });
      expect(mocks.hosted).toHaveBeenCalledWith("p1", now);
    },
  );

  it("stays disconnected when the deployment supplies nothing", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.hosted.mockResolvedValue(null);
    expect(await resolvePageSpeedCredentials("p1", now)).toBeNull();
  });
});
