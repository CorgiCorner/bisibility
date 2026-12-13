import { publicReportView } from "@/lib/report-sharing/projection";
import { defaultShareSettings } from "@/lib/report-sharing/settings";
import { beforeEach, expect, it, vi } from "vitest";
import { sampleChallengeBody } from "./fixtures";
import { parseChallengeReportBody } from "./schema";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/search-insights/queries/ai-search-summary", () => ({
  readProjectAiSearchSummary: read,
}));
vi.mock("./load-search", () => ({
  loadClicksTile: vi.fn(async () => sampleChallengeBody().tiles.clicks),
  loadTopPagesTile: vi.fn(async () => sampleChallengeBody().tiles.topPages),
  loadExistingVsNewTile: vi.fn(async () => sampleChallengeBody().tiles.existingVsNew),
}));
vi.mock("./load-cost", () => ({
  loadCostTile: vi.fn(async () => sampleChallengeBody().tiles.cost),
}));
vi.mock("./load-outcomes", () => ({
  loadActiveDaysTile: vi.fn(async () => sampleChallengeBody().tiles.activeDays),
  loadAiAnswersTile: vi.fn(async () => sampleChallengeBody().tiles.aiAnswers),
  loadConversionsTile: vi.fn(async () => sampleChallengeBody().tiles.conversions),
  loadTop10Tile: vi.fn(async () => sampleChallengeBody().tiles.top10),
}));

const { buildChallengeReport } = await import("./build");

const period = sampleChallengeBody().period;
const summary = {
  clicks: 25,
  ctr: 0.125,
  impressions: 200,
  shareOfWebClicks: 0.25,
  topPages: [{ page: "https://example.com/guide", clicks: 20 }],
  window: { start: period.from, end: period.to },
};
const input = { actorId: "actor_1", projectId: "project_1", from: period.from, days: period.days };

beforeEach(() => {
  vi.clearAllMocks();
});

it("captures the AI summary for the requested period beside the original Web totals", async () => {
  read.mockResolvedValue({ status: "ready", summary });
  const report = await buildChallengeReport(input);
  expect(read).toHaveBeenCalledWith(input.projectId, summary.window);
  expect(report.googleAiSearch).toEqual(summary);
  expect(report.tiles.clicks).toEqual(sampleChallengeBody().tiles.clicks);
  expect(publicReportView(report, defaultShareSettings())).not.toHaveProperty("googleAiSearch");
});

it("accepts older report bodies and rejects an AI summary outside the report dates", () => {
  const old = sampleChallengeBody();
  expect(parseChallengeReportBody(old).success).toBe(true);
  const result = parseChallengeReportBody({
    ...old,
    googleAiSearch: { ...summary, window: { ...summary.window, end: "2099-01-01" } },
  });
  expect(result.success).toBe(false);
  if (!result.success) expect(result.error.issues[0]?.path).toEqual(["googleAiSearch", "window"]);
});
