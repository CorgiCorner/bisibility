import { DRAWER_LIST_ROWS } from "@/lib/search-insights/constants";
import { addDays, dateFromKey } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  coverage: vi.fn(),
  coveredDates: vi.fn(),
  aiDays: vi.fn(),
  prisma: { $queryRaw: vi.fn() },
  scope: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("./ai-search", () => ({
  readAiSearchCoverage: mocks.coverage,
  readAiSearchCoveredDates: mocks.coveredDates,
  readAiSearchPageDays: mocks.aiDays,
}));
vi.mock("./context", () => ({ loadSearchInsightsScope: mocks.scope }));

const { getPageDetail, loadPageDetail } = await import("./page-detail");

const window = { end: "2026-07-08", start: "2026-07-07" };

const days = [
  {
    clicks: 8n,
    date: new Date("2026-07-07T00:00:00.000Z"),
    impressions: 200n,
    positionWeight: 900,
  },
];

const queries = [
  { clicks: 5n, position: 3.2, query: "stored query", total: 12n },
  { clicks: 3n, position: 7.8, query: "another stored query", total: 12n },
];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.aiDays.mockResolvedValue([]);
  mocks.coveredDates.mockResolvedValue({ pages: new Set(["2026-07-08"]) });
});

describe("getPageDetail", () => {
  beforeEach(() => {
    mocks.prisma.$queryRaw.mockResolvedValueOnce(days).mockResolvedValueOnce(queries);
  });

  it("reads the page from its own daily table and the pivot from the query-by-page one", async () => {
    await getPageDetail("project_1", "sc-domain:example.com", window, "https://example.com/guide");

    const [pageSql, pivotSql] = mocks.prisma.$queryRaw.mock.calls.map((call) => call[0].sql);
    expect(pageSql).toContain('FROM "search_analytics_page_daily"');
    expect(pivotSql).toContain('FROM "search_analytics_query_page_daily"');
    expect(pivotSql).toContain('ORDER BY SUM("clicks") DESC');
    expect(mocks.prisma.$queryRaw.mock.calls[1]?.[0].values).toContain(DRAWER_LIST_ROWS);
  });

  it("addresses the day rows by the indexed key hash rather than the unindexed text column", async () => {
    await getPageDetail("project_1", "sc-domain:example.com", window, "https://example.com/guide");

    const [pageSql] = mocks.prisma.$queryRaw.mock.calls.map((call) => call[0].sql);
    expect(pageSql).toContain('"keyHash" = ');
    expect(pageSql).not.toContain('"page" = ');
    expect(mocks.prisma.$queryRaw.mock.calls[0]?.[0].values).toContain(
      dimensionKeyHash(["https://example.com/guide"]),
    );
  });

  it("names the page by its path and keeps the address whole for the link", async () => {
    const detail = await getPageDetail(
      "project_1",
      "sc-domain:example.com",
      window,
      "https://example.com/guide?x=1",
    );

    expect(detail.path).toBe("/guide?x=1");
    expect(detail.url).toBe("https://example.com/guide?x=1");
    expect(detail.perDay).toEqual([
      { clicks: 8, date: "2026-07-07" },
      { clicks: 0, date: "2026-07-08" },
    ]);
    expect(detail.queries.total).toBe(12);
  });

  it("leaves page metrics absent rather than reporting zeros it never read", async () => {
    const detail = await getPageDetail(
      "project_1",
      "sc-domain:example.com",
      window,
      "https://example.com/guide",
    );

    expect(detail).toMatchObject({ engagementRate: null, keyEvents: null, sessions: null });
  });

  it("returns the real page metrics after every contributing day has been reread", async () => {
    mocks.prisma.$queryRaw.mockReset();
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce(days)
      .mockResolvedValueOnce(queries)
      .mockResolvedValueOnce([{ engagedSessions: 21n, keyEvents: 3n, sessions: 42n }]);

    const detail = await getPageDetail(
      "project_1",
      "sc-domain:example.com",
      window,
      "https://example.com/guide/",
      "123456789",
    );

    expect(detail).toMatchObject({ engagementRate: 0.5, keyEvents: 3, sessions: 42 });
    const statement = mocks.prisma.$queryRaw.mock.calls[2]?.[0];
    expect(statement.sql).toContain('FROM "organic_sessions_page_daily"');
    expect(statement.sql).toContain(
      'CASE WHEN bool_or("engagedSessions" IS NULL) THEN NULL ELSE SUM("engagedSessions") END AS "engagedSessions"',
    );
    expect(statement.sql).toContain(
      'CASE WHEN bool_or("keyEvents" IS NULL) THEN NULL ELSE SUM("keyEvents") END AS "keyEvents"',
    );
    expect(statement.values).toContain(dimensionKeyHash(["/guide"]));
  });

  it("keeps mixed reread page metrics unknown for the whole window", async () => {
    mocks.prisma.$queryRaw.mockReset();
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce(days)
      .mockResolvedValueOnce(queries)
      .mockResolvedValueOnce([{ engagedSessions: null, keyEvents: null, sessions: 42n }]);

    const detail = await getPageDetail(
      "project_1",
      "sc-domain:example.com",
      window,
      "https://example.com/guide",
      "123456789",
    );

    expect(detail).toMatchObject({ engagementRate: null, keyEvents: null, sessions: 42 });
    expect(mocks.prisma.$queryRaw.mock.calls[2]?.[0].sql).toContain(
      'CASE WHEN bool_or("engagedSessions" IS NULL) THEN NULL ELSE SUM("engagedSessions") END AS "engagedSessions"',
    );
  });

  it("preserves NULL page aggregates rather than changing them to zero", async () => {
    mocks.prisma.$queryRaw.mockReset();
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce(days)
      .mockResolvedValueOnce(queries)
      .mockResolvedValueOnce([{ engagedSessions: null, keyEvents: null, sessions: null }]);

    const detail = await getPageDetail(
      "project_1",
      "sc-domain:example.com",
      window,
      "https://example.com/guide",
      "123456789",
    );

    expect(detail).toMatchObject({ engagementRate: null, keyEvents: null, sessions: null });
  });
});

describe("loadPageDetail", () => {
  it("re-resolves the requested archived property through the authorized scope", async () => {
    mocks.scope.mockResolvedValue({ projectId: "project_1", property: null, window: null });

    await loadPageDetail("prj_1", {
      page: "https://example.com/guide",
      period: "28",
      property: "sc-domain:archived.example.com",
    });

    expect(mocks.scope).toHaveBeenCalledWith("prj_1", {
      period: "28",
      property: "sc-domain:archived.example.com",
    });
  });

  it("still names the page when the property has no finalized window", async () => {
    mocks.scope.mockResolvedValue({ projectId: "project_1", property: null, window: null });

    const detail = await loadPageDetail("prj_1", { page: "https://example.com/guide" });

    expect(detail.path).toBe("/guide");
    expect(detail.queries).toEqual({ rows: [], total: 0 });
    expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("does not join sessions until their import covers the full compared window", async () => {
    mocks.prisma.$queryRaw.mockResolvedValueOnce(days).mockResolvedValueOnce(queries);
    mocks.scope.mockResolvedValue({
      organicSessions: {
        importState: {
          capHitDays: 0,
          cursorDate: "2026-07-05",
          daysDone: 30,
          daysTotal: 488,
          earliestTargetDate: "2025-03-14",
          finalizedThroughDate: "2026-07-08",
          lastProbeAt: null,
          lastSyncStartedAt: null,
          newestFinalizedDate: "2026-07-08",
          pausedReason: null,
          state: "running",
        },
        property: "123456789",
        status: "connected",
      },
      projectId: "project_1",
      property: "sc-domain:example.com",
      window: {
        current: window,
        previous: { end: "2026-07-06", start: "2026-07-05" },
      },
    });

    const detail = await loadPageDetail("prj_1", { page: "https://example.com/guide" });

    expect(detail.sessions).toBeNull();
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });
});

describe("AI Search drawer reads", () => {
  const page = "https://example.com/guide";
  const property = "sc-domain:example.com";
  const input = { page, period: "7", property, searchType: "discover" } as const;

  it.each([true, false])(
    "includes all covered Web days and keeps uncovered gaps (%s)",
    async (fullyCovered) => {
      const dates = Array.from({ length: 28 }, (_, index) => addDays("2026-07-01", index));
      const window = { start: "2026-07-01", end: "2026-07-28" };
      const covered = new Set(fullyCovered ? dates : dates.slice(0, -1));
      mocks.coveredDates.mockResolvedValue({ pages: covered });
      mocks.aiDays.mockResolvedValue(
        [
          { clicks: 10, impressions: 100, dateKey: "2026-07-28" },
          { clicks: 10, impressions: 100, dateKey: "2026-07-27" },
        ].slice(fullyCovered ? 1 : 0),
      );
      mocks.prisma.$queryRaw
        .mockResolvedValueOnce(
          dates.map((date) => ({ ...days[0], clicks: 100n, date: dateFromKey(date) })),
        )
        .mockResolvedValueOnce([]);
      const detail = await getPageDetail("project_1", property, window, page);
      expect(detail.aiSearch).toMatchObject({
        days: 1,
        shareOfWebClicks: 10 / ((fullyCovered ? 28 : 27) * 100),
        recentClicks: [...Array(12).fill(0), 10, fullyCovered ? 0 : null],
      });
      expect(mocks.coveredDates).toHaveBeenCalledWith(
        { projectId: "project_1", property, searchType: "web" },
        window,
      );
    },
  );

  it("does not show an AI tile for a page with no row on a covered day", async () => {
    mocks.coveredDates.mockResolvedValue({ pages: new Set(["2026-07-07"]) });
    mocks.aiDays.mockResolvedValue([{ clicks: 4, dateKey: "2026-07-08", impressions: 20 }]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce(days).mockResolvedValueOnce([]);
    await expect(getPageDetail("project_1", property, window, page)).resolves.toMatchObject({
      aiSearch: null,
    });
  });

  it("uses the chosen surface and its finalized window even while Performance is waiting", async () => {
    mocks.scope.mockResolvedValue({ projectId: "project_1", property, window: null });
    mocks.coverage.mockResolvedValue({ aggregateThrough: "2026-07-08" });
    mocks.aiDays.mockResolvedValue([{ clicks: 4, dateKey: "2026-07-08", impressions: 20 }]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce(days).mockResolvedValueOnce(queries);

    const detail = await loadPageDetail("prj_1", input);

    expect(mocks.aiDays).toHaveBeenCalledWith({
      page,
      projectId: "project_1",
      property,
      searchType: "discover",
      window: { start: "2026-07-02", end: "2026-07-08" },
    });
    expect(detail.aiSearch).toMatchObject({
      clicks: 4,
      ctr: 0.2,
      impressions: 20,
      shareOfWebClicks: null,
    });
  });

  it("can show Web page data before the first AI import for the selected property", async () => {
    mocks.coverage.mockResolvedValue({ aggregateThrough: null });
    mocks.scope.mockResolvedValue({
      projectId: "project_1",
      property,
      organicSessions: { status: "not_connected" },
      window: { current: window },
    });
    mocks.prisma.$queryRaw.mockResolvedValueOnce(days).mockResolvedValueOnce([]);
    await expect(loadPageDetail("prj_1", { ...input, searchType: "web" })).resolves.toMatchObject({
      aiSearch: null,
      stats: { clicks: 8 },
    });
  });

  it("never substitutes the active property when an AI page request has the wrong property", async () => {
    mocks.scope.mockResolvedValue({
      projectId: "project_1",
      property: "sc-domain:example.org",
      window: null,
    });
    await expect(loadPageDetail("prj_1", input)).resolves.toMatchObject({ path: "/guide" });
    expect(mocks.coverage).not.toHaveBeenCalled();
    expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
