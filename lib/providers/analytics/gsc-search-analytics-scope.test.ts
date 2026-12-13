import { clearProviderRateLimitState } from "@/lib/providers/rate-limit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gscAnalyticsProvider } from "./gsc";

describe("gsc generativeAi scope", () => {
  beforeEach(() => {
    clearProviderRateLimitState();
    vi.stubEnv("BISIBILITY_PROVIDER_RATE_LIMIT_DISABLED", "1");
    vi.stubEnv("GOOGLE_CLIENT_ID", "client_id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client_secret");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const target = String(url);
        if (target.includes("oauth2.googleapis.com/token")) {
          return Response.json({ access_token: "access_token" });
        }
        if (target.includes("/searchAnalytics/query")) {
          return Response.json({
            rows: [{ clicks: 12, ctr: 0.04, impressions: 300, keys: ["2026-07-01"] }],
          });
        }
        return new Response("not found", { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    clearProviderRateLimitState();
  });

  it("serializes generativeAi scope and parses rows without position", async () => {
    const envelope = await gscAnalyticsProvider.fetchSearchAnalyticsEnvelope({
      credentials: { apiKey: "refresh_token", login: "sc-domain:example.com" },
      dataState: "final",
      dimensions: ["date"],
      endDate: "2026-07-01",
      scope: "generativeAi",
      startDate: "2026-06-01",
      type: "web",
    });

    expect(envelope.rows).toEqual([
      { clicks: 12, ctr: 0.04, impressions: 300, keys: ["2026-07-01"] },
    ]);
    const queryCall = vi
      .mocked(fetch)
      .mock.calls.find(([url]) => String(url).includes("/searchAnalytics/query"));
    expect(JSON.parse(String(queryCall?.[1]?.body))).toEqual({
      dataState: "final",
      dimensions: ["date"],
      endDate: "2026-07-01",
      rowLimit: 100,
      scope: "generativeAi",
      startDate: "2026-06-01",
      type: "web",
    });
  });

  it.each(["web", "webMultimodal", "discover"] as const)(
    "accepts supported generativeAi search type %s and empty aggregate dimensions",
    async (type) => {
      await gscAnalyticsProvider.fetchSearchAnalyticsEnvelope({
        credentials: { apiKey: "refresh_token", login: "sc-domain:example.com" },
        dimensions: [],
        endDate: "2026-07-01",
        scope: "generativeAi",
        startDate: "2026-07-01",
        type,
      });

      const queryCalls = vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes("/searchAnalytics/query"));
      expect(JSON.parse(String(queryCalls.at(-1)?.[1]?.body))).toMatchObject({
        dimensions: [],
        scope: "generativeAi",
        type,
      });
    },
  );

  it("rejects omitted dimensions, query dimension, query filter, and unsupported types before calling fetch", async () => {
    const credentials = { apiKey: "refresh_token", login: "sc-domain:example.com" };
    const invalidInputs = [
      {
        credentials,
        endDate: "2026-07-01",
        scope: "generativeAi" as const,
        startDate: "2026-06-01",
      },
      {
        credentials,
        dimensions: ["query"],
        endDate: "2026-07-01",
        scope: "generativeAi" as const,
        startDate: "2026-06-01",
      },
      {
        credentials,
        dimensions: ["page"],
        endDate: "2026-07-01",
        query: "brand",
        scope: "generativeAi" as const,
        startDate: "2026-06-01",
      },
      {
        credentials,
        dimensions: ["date"],
        endDate: "2026-07-01",
        scope: "generativeAi" as const,
        startDate: "2026-06-01",
        type: "news" as const,
      },
    ];

    for (const input of invalidInputs) {
      await expect(gscAnalyticsProvider.fetchSearchAnalyticsEnvelope(input)).rejects.toThrow(
        /generativeAi/,
      );
    }

    const queryCalls = vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).includes("/searchAnalytics/query"));
    expect(queryCalls).toHaveLength(0);
  });
});
