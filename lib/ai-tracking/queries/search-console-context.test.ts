import { dimensionKeyHash } from "@/lib/search-insights/keys";
import { beforeEach, expect, it, vi } from "vitest";
import {
  readAiVisibilitySearchConsole,
  readAiVisibilitySearchConsolePages,
} from "./search-console-context";

const mocks = vi.hoisted(() => ({
  ai: vi.fn(),
  coverage: vi.fn(),
  resolveConnection: vi.fn(),
  query: vi.fn(),
  web: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: mocks.query } }));
vi.mock("@/lib/search-insights/queries/ai-search", () => ({
  readAiSearchCoveredDates: mocks.coverage,
  readAiSearchDays: mocks.ai,
  readWebDays: mocks.web,
}));
vi.mock("@/lib/search-insights/sync/credentials", () => ({
  resolveSearchInsightsConnection: mocks.resolveConnection,
}));

const input = {
  from: new Date("2026-12-01T22:00:00Z"),
  now: new Date("2026-12-08T22:00:00Z"),
  projectId: "project_1",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.resolveConnection.mockResolvedValue({ property: "sc-domain:example.com" });
});

it("uses the current period and overlapping AI and Web Search days", async () => {
  mocks.coverage.mockResolvedValue({ aggregate: new Set(["2026-12-01", "2026-12-02"]) });
  mocks.ai.mockResolvedValue([{ dateKey: "2026-12-01", clicks: 12, impressions: 200 }]);
  mocks.web.mockResolvedValue([
    { dateKey: "2026-12-01", clicks: 40, impressions: 400 },
    { dateKey: "2026-12-02", clicks: 20, impressions: 200 },
    { dateKey: "2026-12-03", clicks: 20, impressions: 200 },
  ]);

  await expect(readAiVisibilitySearchConsole(input)).resolves.toEqual({
    status: "ready",
    clicks: 12,
    ctr: 0.06,
    impressions: 200,
    propertyLabel: "example.com",
    window: { start: "2026-12-01", end: "2026-12-07" },
    shareOfWebClicks: 0.2,
  });
  expect(mocks.ai).toHaveBeenCalledWith(
    { projectId: "project_1", property: "sc-domain:example.com", searchType: "web" },
    { start: "2026-12-01", end: "2026-12-07" },
  );
});

it("distinguishes no connection and no stored coverage from zero", async () => {
  mocks.resolveConnection.mockResolvedValueOnce(null);
  mocks.coverage.mockResolvedValueOnce({ aggregate: new Set() });
  await expect(readAiVisibilitySearchConsole(input)).resolves.toEqual({ status: "not_connected" });
  await expect(readAiVisibilitySearchConsole(input)).resolves.toMatchObject({
    propertyLabel: "example.com",
    status: "waiting",
  });
  expect(mocks.ai).not.toHaveBeenCalled();
  expect(mocks.web).not.toHaveBeenCalled();
});

it("keeps a creator property outside the website attribution bridge", async () => {
  mocks.resolveConnection.mockResolvedValue({
    property: "sc-creator-profile:example.com/@Creator",
  });
  await expect(readAiVisibilitySearchConsole(input)).resolves.toEqual({ status: "not_connected" });
  await expect(
    readAiVisibilitySearchConsolePages(input, ["https://example.com/guide"]),
  ).resolves.toEqual({
    byPage: new Map(),
    connected: false,
  });
  expect(mocks.coverage).not.toHaveBeenCalled();
  expect(mocks.query).not.toHaveBeenCalled();
});

it("queries the exact owned URLs and period together in one read", async () => {
  const urls = ["https://example.com/guide", "https://blog.example.com/guide"];
  mocks.query.mockResolvedValue([
    { page: urls[0], clicks: 3n, impressions: 164n },
    { page: urls[1], clicks: 1n, impressions: 40n },
  ]);
  const result = await readAiVisibilitySearchConsolePages(input, urls);
  expect(result.byPage.get(urls[0])).toEqual({ clicks: 3, impressions: 164 });
  expect(result.byPage.get(urls[1])).toEqual({ clicks: 1, impressions: 40 });
  expect(mocks.query).toHaveBeenCalledTimes(1);
  const query = mocks.query.mock.calls[0][0];
  expect(query.sql).toContain('"keyHash" = ANY(');
  expect(query.sql).toContain('FROM "search_analytics_ai_page_daily"');
  expect(query.values).toContainEqual(urls.map((url) => dimensionKeyHash([url])));
  expect(query.values).toContainEqual(new Date("2026-12-07T00:00:00Z"));
});
