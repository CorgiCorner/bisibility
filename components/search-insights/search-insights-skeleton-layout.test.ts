import { describe, expect, it } from "vitest";
import {
  searchInsightsBodySkeletonLayout,
  searchInsightsGa4CardSkeleton,
} from "./search-insights-skeleton-layout";

const testWindow = {
  current: { end: "2026-07-08", start: "2026-06-11" },
  previous: { end: "2026-06-10", start: "2026-05-14" },
};

describe("searchInsightsGa4CardSkeleton", () => {
  it("resolves all GA4 OAuth and connect variants in settled precedence order", () => {
    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: {
          error: null,
          provider: "ga4",
          setup: {
            failure: { action: "reconnect", reason: "auth" },
            properties: [],
            provider: "ga4",
            requiresReauth: true,
          },
        },
        hasConversions: true,
        organicSessionsStatus: "not_connected",
      }),
    ).toEqual({
      failure: { action: "reconnect", reason: "auth" },
      kind: "oauth-reauth",
    });

    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: {
          error: null,
          provider: "ga4",
          setup: {
            error: "Rate limited",
            failureClass: "rate_limit",
            properties: [],
            provider: "ga4",
          },
        },
        hasConversions: true,
        organicSessionsStatus: "not_connected",
      }),
    ).toEqual({
      error: "Rate limited",
      failure: null,
      failureClass: "rate_limit",
      hasError: true,
      kind: "oauth-manual",
    });

    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: {
          error: null,
          provider: "ga4",
          setup: {
            properties: [{ label: "Main site", value: "properties/123" }],
            provider: "ga4",
          },
        },
        hasConversions: true,
        organicSessionsStatus: "not_connected",
      }),
    ).toEqual({
      hasError: false,
      kind: "oauth-select",
    });

    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: { error: "Access denied", provider: "ga4", setup: null },
        hasConversions: false,
        organicSessionsStatus: "connected",
      }),
    ).toEqual({
      error: "Access denied",
      kind: "oauth-error",
    });

    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: { error: null, provider: "gsc", setup: { provider: "gsc" } },
        hasConversions: true,
        organicSessionsStatus: "not_connected",
      }),
    ).toEqual({ kind: "connect" });

    expect(
      searchInsightsGa4CardSkeleton({
        ga4Oauth: { error: null, provider: "ga4", setup: { provider: "gsc" } },
        hasConversions: true,
        organicSessionsStatus: "not_connected",
      }),
    ).toEqual({ kind: "none" });
  });

  it("bounds queryRows, propagates waitingForDays, and showsPagesLens independently of lens", () => {
    const coveredImportState = {
      cursorDate: null,
      earliestTargetDate: "2026-05-14",
      finalizedThroughDate: "2026-07-08",
      state: "completed",
    };
    const scope = {
      organicSessions: {
        importState: null,
        keyEventsConfigured: null,
        property: null,
        status: "not_connected",
      },
      property: "sc-domain:example.com",
      window: testWindow,
    };
    expect(searchInsightsBodySkeletonLayout(scope).queryRows).toBe(10);
    expect(searchInsightsBodySkeletonLayout({ ...scope, queryCount: null }).queryRows).toBe(10);
    expect(searchInsightsBodySkeletonLayout({ ...scope, queryCount: 0 }).queryRows).toBe(0);
    expect(searchInsightsBodySkeletonLayout({ ...scope, queryCount: 1 }).queryRows).toBe(1);
    expect(searchInsightsBodySkeletonLayout({ ...scope, queryCount: 5 }).queryRows).toBe(5);
    expect(searchInsightsBodySkeletonLayout({ ...scope, queryCount: 25 }).queryRows).toBe(10);
    expect(
      searchInsightsBodySkeletonLayout({ ...scope, firstViewReady: false, queryCount: 0 })
        .queryEmptyReason,
    ).toBe("waitingForDays");
    expect(
      searchInsightsBodySkeletonLayout({ ...scope, firstViewReady: false, queryCount: 0 }),
    ).toMatchObject({ pagesEmptyReason: "waitingForDays", pagesRows: 0 });
    expect(
      searchInsightsBodySkeletonLayout({ ...scope, firstViewReady: true, queryCount: 0 }),
    ).toMatchObject({
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      queryEmptyReason: "noTraffic",
    });
    expect(searchInsightsBodySkeletonLayout(scope).showPagesLens).toBe(false);
    expect(
      searchInsightsBodySkeletonLayout({
        ...scope,
        lens: "search",
        organicSessions: {
          importState: coveredImportState,
          keyEventsConfigured: true,
          property: "properties/1",
          status: "connected",
        },
      }).showPagesLens,
    ).toBe(true);
  });
});
