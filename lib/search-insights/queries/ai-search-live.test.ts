import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderRateLimitedError } from "@/lib/providers/rate-limit-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  cache: vi.fn(),
  connection: vi.fn(),
  fetchEnvelope: vi.fn(),
  session: vi.fn(),
  usage: vi.fn(),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  assertRequestAccess: mocks.access,
  withRequestAccessScope: (run: () => unknown) => run(),
}));
vi.mock("@/lib/provider-lookups/cache", () => ({ withProviderLookupCache: mocks.cache }));
vi.mock("@/lib/providers/analytics/gsc-search-analytics", () => ({
  createGscSearchAnalyticsSession: mocks.session,
}));
vi.mock("@/lib/search-insights/sync/credentials", () => ({
  readSearchInsightsConnection: mocks.connection,
}));
vi.mock("@/lib/search-insights/sync/request-usage", () => ({
  accountSearchAnalyticsRequests: mocks.usage,
}));

const { readAiSearchLiveBreakdown } = await import("./ai-search-live");

const input = {
  dimension: "country",
  projectId: "internal_1",
  property: "sc-domain:example.com",
  searchType: "web",
  window: { end: "2026-06-07", start: "2026-06-01" },
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue(undefined);
  mocks.connection.mockResolvedValue({
    connection: { credentials: {}, property: input.property },
    problem: null,
  });
  mocks.cache.mockImplementation(async ({ load }) => ({ status: "ready", value: await load() }));
  mocks.session.mockResolvedValue({ fetchEnvelope: mocks.fetchEnvelope });
  mocks.usage.mockImplementation(({ session }) => session);
  mocks.fetchEnvelope.mockResolvedValue({
    rows: [{ clicks: 4, impressions: 20, keys: [" usa "] }],
  });
});

describe("AI Search live breakdown", () => {
  it("keeps finalized live country data in its own scope and request ledger", async () => {
    await expect(readAiSearchLiveBreakdown(input)).resolves.toMatchObject({
      rows: [{ clicks: 4, ctr: 0.2, impressions: 20, key: "usa" }],
      status: "ready",
    });
    expect(mocks.usage).toHaveBeenCalledWith(expect.objectContaining({ source: "gsc_ai" }));
    expect(mocks.fetchEnvelope).toHaveBeenCalledWith(
      expect.objectContaining({
        dataState: "final",
        dimensions: ["country"],
        endDate: input.window.end,
        scope: "generativeAi",
        startDate: input.window.start,
        type: "web",
      }),
    );
  });

  it("blocks activation refusals before resolving credentials or touching the cache", async () => {
    mocks.access.mockRejectedValue(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({
      status: "activation_required",
    });
    expect(mocks.connection).not.toHaveBeenCalled();
    expect(mocks.cache).not.toHaveBeenCalled();
  });

  it("asks for reauthorization for stored connection problems and provider auth failures", async () => {
    mocks.connection.mockResolvedValueOnce({ connection: null, problem: "needs_reauth" });
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({ status: "needs_reauth" });
    expect(mocks.session).not.toHaveBeenCalled();

    mocks.fetchEnvelope.mockRejectedValue(new ProviderAuthError("gsc"));
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({ status: "needs_reauth" });
  });

  it("never fetches a live result from another property", async () => {
    mocks.connection.mockResolvedValue({ connection: { property: "sc-domain:example.org" } });
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({ status: "unavailable" });
    expect(mocks.cache).not.toHaveBeenCalled();
  });

  it("maps both contention and provider throttle to rate limited", async () => {
    mocks.cache.mockResolvedValueOnce({ status: "contended" });
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({ status: "rate_limited" });

    mocks.fetchEnvelope.mockRejectedValue(
      new ProviderRateLimitedError("gsc", { retryAfterMs: 20 }),
    );
    await expect(readAiSearchLiveBreakdown(input)).resolves.toEqual({ status: "rate_limited" });
  });

  it("propagates unexpected errors to the retryable failure state in the client", async () => {
    const error = new Error("Offline");
    mocks.fetchEnvelope.mockRejectedValue(error);
    await expect(readAiSearchLiveBreakdown(input)).rejects.toBe(error);
  });
});
