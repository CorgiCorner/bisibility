import { dateFromKey } from "@/lib/search-insights/dates";
import { beforeEach, expect, it, vi } from "vitest";
import { compareWindow } from "./compare-model";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    $queryRaw: vi.fn(),
    searchAnalyticsSyncPartition: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma }));

const { readCompareAiDeltas } = await import("./compare-ai-read");

const projectId = "project_1";
const property = "sc-domain:example.com";
const window = compareWindow("2026-10-10", "2026-10-11");
const scope = {
  changedTagId: "tag_changed",
  from: dateFromKey(window.before[0]),
  host: "example.com",
  projectId,
  to: dateFromKey(window.after[1]),
  unchangedTagId: "tag_control",
};
const partitions = [...window.before, ...window.after].map((day) => ({
  date: dateFromKey(day),
  dimensions: "page",
}));

beforeEach(() => {
  vi.resetAllMocks();
  prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue(partitions);
});

it("requires final page partitions on both sides before running the AI comparison", async () => {
  prisma.searchAnalyticsSyncPartition.findMany.mockResolvedValue([
    ...partitions.slice(0, -1),
    { dimensions: "date", date: partitions.at(-1)?.date },
  ]);
  await expect(
    readCompareAiDeltas(scope, property, window, { changed: 2, unchanged: 1 }),
  ).resolves.toBeNull();
  expect(prisma.$queryRaw).not.toHaveBeenCalled();
});

it("compares page groups using only stored AI counts and computes weighted CTR in points", async () => {
  prisma.$queryRaw.mockResolvedValue([
    { tagId: scope.changedTagId, after: false, clicks: 10, impressions: 100 },
    { tagId: scope.changedTagId, after: true, clicks: 30, impressions: 150 },
    { tagId: scope.unchangedTagId, after: true, clicks: 5, impressions: 70 },
  ]);
  await expect(
    readCompareAiDeltas(scope, property, window, { changed: 2, unchanged: 1 }),
  ).resolves.toEqual({
    changed: { clicks: 20, impressions: 50, ctrPoints: 10 },
    unchanged: { clicks: 5, impressions: 70, ctrPoints: null },
  });
  const sql = prisma.$queryRaw.mock.calls[0][0];
  expect(sql.sql).toContain('FROM "search_analytics_ai_page_daily"');
  expect(sql.sql).not.toContain('FROM "search_analytics_page_daily"');
  expect(sql.sql).toContain("COUNT(DISTINCT tag_id) > 1");
  expect(sql.sql).toMatch(/GROUP BY path, "after"[\s\S]+JOIN ai ON/);
  expect(sql.values).toEqual(
    expect.arrayContaining([scope.from, scope.to, dateFromKey(window.moment), projectId, property]),
  );
});
