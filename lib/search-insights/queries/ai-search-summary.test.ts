import { dateFromKey } from "@/lib/search-insights/dates";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connection, prisma } = vi.hoisted(() => ({
  connection: vi.fn(),
  prisma: {
    $queryRaw: vi.fn(),
    searchAnalyticsAiDaily: { findMany: vi.fn() },
    searchAnalyticsDaily: { findMany: vi.fn() },
    searchAnalyticsSyncPartition: { findMany: vi.fn(), groupBy: vi.fn() },
  },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma }));
vi.mock("@/lib/search-insights/sync/credentials", () => ({
  readSearchInsightsConnection: connection,
}));

const { readProjectAiSearchSummary } = await import("./ai-search-summary");
const property = "sc-domain:example.com";
const projectId = "internal_1";
const dates = ["2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11"].map(dateFromKey);
const page = "https://example.com/guide";
const partitions = dates.flatMap((date) => [
  { date, dimensions: "date" },
  { date, dimensions: "page" },
]);

beforeEach(() => {
  vi.resetAllMocks();
  connection.mockResolvedValue({ connection: { property } });
  prisma.searchAnalyticsSyncPartition.groupBy.mockResolvedValue([
    { _max: { date: dates[3] }, dimensions: "date" },
  ]);
  prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue(partitions);
  prisma.searchAnalyticsAiDaily.findMany.mockResolvedValue([]);
  prisma.searchAnalyticsDaily.findMany.mockResolvedValue([]);
  prisma.$queryRaw.mockResolvedValue([]);
});

describe("stored AI Search summary", () => {
  it("does not read AI rows without a connected property", async () => {
    connection.mockResolvedValue({ connection: null });
    await expect(readProjectAiSearchSummary(projectId, 2)).resolves.toEqual({
      status: "noProperty",
    });
    expect(prisma.searchAnalyticsSyncPartition.groupBy).not.toHaveBeenCalled();
  });

  it("distinguishes unfinished imports from a finalized zero window", async () => {
    prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValueOnce(partitions.slice(0, -2));
    await expect(readProjectAiSearchSummary(projectId, 2)).resolves.toEqual({
      status: "importing",
    });
    expect(prisma.searchAnalyticsAiDaily.findMany).not.toHaveBeenCalled();
    await expect(readProjectAiSearchSummary(projectId, 2)).resolves.toEqual({ status: "empty" });
  });

  it("compares covered windows and divides by overlapping stored Web clicks only", async () => {
    prisma.searchAnalyticsAiDaily.findMany.mockResolvedValue([
      { date: dates[0], clicks: 10, impressions: 150 },
      { date: dates[2], clicks: 25, impressions: 200 },
    ]);
    prisma.searchAnalyticsDaily.findMany.mockResolvedValue([
      { date: dates[2], clicks: 100, impressions: 400 },
    ]);
    prisma.$queryRaw.mockResolvedValue([
      { page, clicks: 25n, impressions: 200n, previousClicks: 10n },
    ]);
    await expect(readProjectAiSearchSummary(projectId, 2)).resolves.toEqual({
      status: "ready",
      summary: {
        clicks: 25,
        impressions: 200,
        ctr: 0.125,
        topPages: [{ page, clicks: 25 }],
        shareOfWebClicks: 0.25,
        window: { start: "2026-11-10", end: "2026-11-11" },
      },
      previous: { clicks: 10, impressions: 150, ctr: 10 / 150 },
      rising: { page, change: 1.5 },
    });
    const statement = prisma.$queryRaw.mock.calls[1][0];
    expect(statement.sql).toMatch(
      /"previousClicks" > 0[\s\S]*ORDER BY "clicks"::float8[\s\S]*LIMIT/,
    );
    expect(statement.values).toContain(1);
    expect(prisma.searchAnalyticsSyncPartition.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId,
          property,
          searchType: "web",
          source: "gsc_ai",
          dataState: "final",
        }),
      }),
    );
  });

  it("keeps a report range within its dates and the newest stored finalized day", async () => {
    prisma.searchAnalyticsAiDaily.findMany.mockResolvedValue([
      { date: dates[3], clicks: 2, impressions: 10 },
    ]);
    await expect(
      readProjectAiSearchSummary(projectId, { start: "2026-11-11", end: "2026-11-20" }),
    ).resolves.toMatchObject({
      status: "ready",
      previous: null,
      rising: null,
      summary: { window: { start: "2026-11-11", end: "2026-11-11" }, shareOfWebClicks: null },
    });
    expect(prisma.searchAnalyticsAiDaily.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId, property, searchType: "web", date: { gte: dates[3], lte: dates[3] } },
      }),
    );
  });
});
