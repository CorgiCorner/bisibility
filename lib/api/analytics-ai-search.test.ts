import { beforeEach, expect, it, vi } from "vitest";
import { getAiSearchPerformance } from "./analytics-ai-search";
import type { ApiContext } from "./context";

const mocks = vi.hoisted(() => ({
  coverage: vi.fn(),
  dates: vi.fn(),
  days: vi.fn(),
  live: vi.fn(),
  pages: vi.fn(),
  property: vi.fn(),
}));
vi.mock("@/lib/search-insights/queries/property-scope", () => ({
  readSearchInsightsPropertyScope: mocks.property,
}));
vi.mock("@/lib/search-insights/queries/ai-search", async (original) => ({
  ...(await original<typeof import("@/lib/search-insights/queries/ai-search")>()),
  readAiSearchCoverage: mocks.coverage,
  readAiSearchCoveredDates: mocks.dates,
  readAiSearchDays: mocks.days,
  readAiSearchPages: mocks.pages,
}));
vi.mock("@/lib/search-insights/queries/ai-search-live", () => ({
  readAiSearchLiveBreakdown: mocks.live,
}));

const projectId = "prj_a00000000000000000000000";
const property = "sc-domain:example.com";
const explicit = "start_date=2026-05-18&end_date=2026-05-20";

function call(query = explicit, project = projectId) {
  const url = new URL(
    `https://example.com/api/v1/projects/${project}/analytics/ai-search?${query}`,
  );
  const ctx = {
    auth: { project: { id: "project", publicId: projectId } },
    headers: new Headers(),
    instance: url.pathname,
    req: new Request(url),
    url,
  } as ApiContext;
  return getAiSearchPerformance(ctx, project);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.property.mockResolvedValue({
    connection: { status: "connected" },
    selection: { property, view: "active" },
    matchesRequested: true,
  });
  mocks.coverage.mockResolvedValue({ aggregateThrough: "2026-05-20", pagesThrough: "2026-05-19" });
  mocks.dates.mockResolvedValue({
    aggregate: new Set(["2026-05-18", "2026-05-19", "2026-05-20"]),
    pages: new Set(["2026-05-19"]),
  });
  mocks.days.mockResolvedValue([
    { clicks: 6, impressions: 12, dateKey: "2026-05-18" },
    { clicks: 2, impressions: 8, dateKey: "2026-05-20" },
  ]);
});

it.each([
  "dimension=keyword",
  "search_type=image",
  "start_date=2026-05-17&end_date=2026-05-20",
  "start_date=2026-05-18",
  "start_date=2026-05-20&end_date=2026-05-18",
  "start_date=2026-05-18&end_date=2026-05-20&period=7",
  "start_date=2026-05-18&end_date=2026-05-32",
  "start_date=2026-05-18&end_date=2027-05-19",
  "limit=201",
  "offset=-1",
])("rejects invalid input %s before reading project data", async (query) => {
  await expect(call(query)).rejects.toHaveProperty("name", "ZodError");
  expect(mocks.property).not.toHaveBeenCalled();
});

it("rejects an explicit end beyond finalized AI Search coverage", async () => {
  await expect(call("start_date=2026-05-18&end_date=2026-05-21")).rejects.toThrow(
    "latest finalized AI Search day",
  );
  expect(mocks.days).not.toHaveBeenCalled();
  expect(mocks.live).not.toHaveBeenCalled();
});

it("clamps preset dates to the history floor and paginates covered zero days", async () => {
  const response = await call("period=90&limit=1&offset=1");
  expect(await response.json()).toMatchObject({
    source: "stored",
    search_type: "web",
    property,
    start_date: "2026-05-18",
    end_date: "2026-05-20",
    rows: [{ key: "2026-05-19", clicks: 0, impressions: 0, ctr: null }],
    totals: { clicks: 8, impressions: 20, ctr: 0.4 },
    coverage: { data_through: "2026-05-20", history_floor: "2026-05-18", fully_covered: true },
    result: { next_offset: 2, row_cap: 1, rows_returned: 1 },
  });
});

it("paginates grouped pages separately from site-wide totals and reports page coverage", async () => {
  mocks.pages.mockResolvedValue([
    { page: "https://example.com/a", clicks: 2, impressions: 10, previousClicks: 0 },
    { page: "https://example.com/b", clicks: 1, impressions: 5, previousClicks: 0 },
  ]);
  const response = await call(`${explicit}&dimension=page&search_type=discover&limit=1&offset=2`);
  expect(mocks.pages).toHaveBeenCalledExactlyOnceWith(
    { projectId: "project", property, searchType: "discover" },
    { current: { start: "2026-05-18", end: "2026-05-20" }, previous: null },
    2,
    2,
  );
  expect(await response.json()).toMatchObject({
    rows: [{ key: "https://example.com/a", clicks: 2, impressions: 10, ctr: 0.2 }],
    totals: { clicks: 8, impressions: 20, ctr: 0.4 },
    coverage: { data_through: "2026-05-19", fully_covered: false },
    result: { next_offset: 3 },
  });
});

it("reads an archived property from storage and refuses its live dimensions", async () => {
  const archived = "sc-domain:example.org";
  mocks.property.mockResolvedValue({
    connection: { status: "connected" },
    selection: { property: archived, view: "archived" },
    matchesRequested: true,
  });
  expect((await call(`${explicit}&property=${archived}&dimension=device`)).status).toBe(404);
  expect(mocks.coverage).not.toHaveBeenCalled();
  expect(mocks.live).not.toHaveBeenCalled();
  expect((await call(`${explicit}&property=${archived}`)).status).toBe(200);
  expect(mocks.days).toHaveBeenCalledWith(
    { projectId: "project", property: archived, searchType: "web" },
    { start: "2026-05-18", end: "2026-05-20" },
  );
});

it("rejects an unmatched explicit property before it can read the default", async () => {
  mocks.property.mockResolvedValue({
    connection: { status: "connected" },
    selection: { property, view: "active" },
    matchesRequested: false,
  });
  expect((await call("property=sc-domain:example.org")).status).toBe(404);
  expect(mocks.coverage).not.toHaveBeenCalled();
});

it("returns 404 when no finalized date is available", async () => {
  mocks.coverage.mockResolvedValue({ aggregateThrough: null, pagesThrough: null });
  expect((await call()).status).toBe(404);
  expect(mocks.days).not.toHaveBeenCalled();
});

it("checks project scope before reading properties", async () => {
  expect((await call(explicit, "prj_b00000000000000000000000")).status).toBe(403);
  expect(mocks.property).not.toHaveBeenCalled();
});
