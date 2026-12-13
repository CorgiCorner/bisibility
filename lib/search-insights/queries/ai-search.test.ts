import { dateFromKey } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    $queryRaw: vi.fn(),
    searchAnalyticsAiDaily: { findMany: vi.fn() },
    searchAnalyticsAiPageDaily: { findMany: vi.fn() },
    searchAnalyticsDaily: { findMany: vi.fn() },
    searchAnalyticsSyncPartition: { findMany: vi.fn(), groupBy: vi.fn() },
  },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma }));

const { getAiSearchOverview, readAiSearchPageDays, readAiSearchPages } = await import(
  "./ai-search"
);
const scope = {
  projectId: "internal_1",
  property: "sc-domain:example.com",
  searchType: "web",
} as const;
const window = { start: "2026-05-18", end: "2026-05-20" };
const date = dateFromKey(window.end);
const page = "https://example.com/guide";

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$queryRaw.mockResolvedValue([]);
  prisma.searchAnalyticsAiDaily.findMany.mockResolvedValue([]);
  prisma.searchAnalyticsAiPageDaily.findMany.mockResolvedValue([]);
  prisma.searchAnalyticsDaily.findMany.mockResolvedValue([]);
  prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue([]);
  prisma.searchAnalyticsSyncPartition.groupBy.mockResolvedValue([
    { _max: { date }, dimensions: "date" },
    { _max: { date }, dimensions: "page" },
  ]);
});

describe("getAiSearchOverview", () => {
  it.each(["web", "webMultimodal", "discover"] as const)(
    "waits for finalized aggregate coverage from this property and %s",
    async (searchType) => {
      const surfaceScope = { ...scope, searchType };
      prisma.searchAnalyticsSyncPartition.groupBy.mockResolvedValue([
        { _max: { date }, dimensions: "page" },
      ]);
      await expect(getAiSearchOverview({ ...surfaceScope, days: 7 })).resolves.toEqual({
        coverage: { aggregateThrough: null, pagesThrough: window.end },
        status: "waiting",
      });
      expect(prisma.searchAnalyticsSyncPartition.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            ...surfaceScope,
            dataState: "final",
            date: { gte: dateFromKey("2026-05-18") },
            dimensions: { in: ["date", "page"] },
            source: "gsc_ai",
          },
        }),
      );
      expect(prisma.searchAnalyticsAiDaily.findMany).not.toHaveBeenCalled();
    },
  );

  it("uses stored zeroes for covered days, compares overlapping Web days, and exposes page lag", async () => {
    const zeroDate = dateFromKey("2026-05-19");
    prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue([
      { date, dimensions: "date" },
      { date: zeroDate, dimensions: "date" },
      { date, dimensions: "page" },
    ]);
    prisma.searchAnalyticsAiDaily.findMany.mockResolvedValue([
      { date, clicks: 4, impressions: 20 },
    ]);
    prisma.searchAnalyticsDaily.findMany.mockResolvedValue([
      { date, clicks: 10, impressions: 100 },
      { date: zeroDate, clicks: 10, impressions: 100 },
    ]);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ clicks: 12n, impressions: 80n, page, previousClicks: 0n }])
      .mockResolvedValueOnce([{ aiClicks: 4n, page, webClicks: 80n }]);

    await expect(getAiSearchOverview({ ...scope, days: 7 })).resolves.toMatchObject({
      pages: [{ clicks: 12, clickChange: null, page, shareOfWebClicks: 0.05, signal: null }],
      pagesReady: false,
      perDay: [
        { clicks: null, dateKey: window.start, impressions: null },
        { clicks: 0, dateKey: "2026-05-19", impressions: 0 },
        { clicks: 4, dateKey: window.end, impressions: 20 },
      ],
      previousTotals: null,
      shareOfWebClicks: 0.2,
      shareOfWebImpressions: 0.1,
      status: "ready",
    });
    const share = prisma.$queryRaw.mock.calls[1]?.[0];
    expect(share.sql).toContain('LEFT JOIN "search_analytics_ai_page_daily"');
    expect(share.values).toContainEqual([window.end]);
    expect(share.values).toContainEqual([dimensionKeyHash([page])]);
    expect(prisma.searchAnalyticsAiDaily.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...scope, date: { gte: dateFromKey(window.start), lte: date } },
      }),
    );
  });

  it.each(["webMultimodal", "discover"] as const)(
    "does not use overall Web Search as the denominator for %s",
    async (searchType) => {
      await expect(getAiSearchOverview({ ...scope, days: 7, searchType })).resolves.toMatchObject({
        shareOfWebClicks: null,
        shareOfWebImpressions: null,
      });
      expect(prisma.searchAnalyticsDaily.findMany).not.toHaveBeenCalled();
    },
  );
});

describe("AI Search page reads", () => {
  it("aggregates pages and their previous clicks before applying pagination", async () => {
    prisma.$queryRaw.mockResolvedValue([
      { clicks: 12n, impressions: 80n, page, previousClicks: 3n },
    ]);
    const previous = { start: "2026-05-18", end: "2026-05-20" };
    const current = { start: "2026-05-21", end: "2026-05-23" };
    await expect(readAiSearchPages(scope, { current, previous }, 10, 5)).resolves.toEqual([
      { clicks: 12, impressions: 80, page, previousClicks: 3 },
    ]);
    const statement = prisma.$queryRaw.mock.calls[0]?.[0];
    expect(statement.sql).toMatch(
      /FROM "search_analytics_ai_page_daily"[\s\S]+GROUP BY "keyHash"[\s\S]+LIMIT[\s\S]+OFFSET/,
    );
    expect(statement.values).toEqual([
      dateFromKey(current.start),
      dateFromKey(current.start),
      dateFromKey(current.start),
      scope.projectId,
      scope.property,
      scope.searchType,
      dateFromKey(previous.start),
      dateFromKey(current.end),
      10,
      5,
    ]);
  });

  it("reads a page using the indexed hash, selected surface and date window", async () => {
    prisma.searchAnalyticsAiPageDaily.findMany.mockResolvedValue([
      { date, clicks: 4, impressions: 20 },
    ]);
    await expect(
      readAiSearchPageDays({ ...scope, page, searchType: "discover", window }),
    ).resolves.toEqual([{ clicks: 4, dateKey: window.end, impressions: 20 }]);
    expect(prisma.searchAnalyticsAiPageDaily.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          ...scope,
          date: { gte: dateFromKey(window.start), lte: date },
          keyHash: dimensionKeyHash([page]),
          searchType: "discover",
        },
      }),
    );
  });
});
