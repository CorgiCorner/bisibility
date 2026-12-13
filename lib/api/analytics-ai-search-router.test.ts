import { beforeEach, expect, it, vi } from "vitest";
import { handleApiRequest } from "./router";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  live: vi.fn(),
  pages: vi.fn(),
}));
vi.mock("./router", async (original) =>
  (await import("./response-capture.test-support")).captureRouter(await original()),
);
vi.mock("./auth", async (original) => ({
  ...(await original<typeof import("./auth")>()),
  authenticateBearer: mocks.auth,
}));
vi.mock("./ratelimit", () => ({
  checkRateLimit: vi.fn(async () => ({ headers: new Headers(), success: true })),
}));
vi.mock("@/lib/providers/crypto", () => ({
  decryptProviderCredentials: () => ({ login: "sc-domain:example.com" }),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    providerConnection: {
      findUnique: async () => ({ credentialsEncrypted: "fixture", status: "connected" }),
    },
    searchAnalyticsSyncPartition: {
      groupBy: async () => [
        { dimensions: "date", _max: { date: new Date("2026-05-19") } },
        { dimensions: "page", _max: { date: new Date("2026-05-18") } },
      ],
      findMany: async () => [
        { dimensions: "date", date: new Date("2026-05-18") },
        { dimensions: "date", date: new Date("2026-05-19") },
        { dimensions: "page", date: new Date("2026-05-18") },
      ],
    },
    searchAnalyticsAiDaily: {
      findMany: async () => [{ date: new Date("2026-05-18"), clicks: 3, impressions: 15 }],
    },
    $queryRaw: mocks.pages,
  },
}));
vi.mock("@/lib/search-insights/queries/ai-search-live", () => ({
  readAiSearchLiveBreakdown: mocks.live,
}));

const projectId = "prj_a00000000000000000000000";
const auth = {
  kind: "project_key",
  creatorRole: "owner",
  apiKey: { id: "key", projectId: "project", scopes: ["read"] },
  project: { id: "project", publicId: projectId, name: "Example", domain: "example.com" },
};

function call(query = "") {
  const url = new URL(
    `https://example.com/api/v1/projects/${projectId}/analytics/ai-search?${query}`,
  );
  return handleApiRequest(
    new Request(url, { headers: { authorization: "Bearer bsb_key_test_example" } }),
    ["projects", projectId, "analytics", "ai-search"],
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue(auth);
});

it("serves stored rows, finalized zero days and an aggregate independent of pagination", async () => {
  const response = await call();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    rows: [
      { key: "2026-05-18", clicks: 3, impressions: 15, ctr: 0.2 },
      { key: "2026-05-19", clicks: 0, impressions: 0, ctr: null },
    ],
    totals: { clicks: 3, impressions: 15, ctr: 0.2 },
    coverage: { data_through: "2026-05-19", fully_covered: true },
  });
});

it("serves pages with separate through-date and coverage", async () => {
  mocks.pages.mockResolvedValue([
    { page: "https://example.com/", clicks: 2n, impressions: 10n, previousClicks: 0n },
  ]);
  const response = await call("dimension=page");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    rows: [{ key: "https://example.com/" }],
    totals: { clicks: 3 },
    coverage: { data_through: "2026-05-18", fully_covered: false },
  });
});

it.each(["web", "webMultimodal", "discover"])(
  "serves a live %s read through the REST resource with its finalized window",
  async (searchType) => {
    mocks.live.mockResolvedValue({
      status: "ready",
      fetchedAt: "2026-05-25T00:00:00.000Z",
      rows: [
        { key: "usa", clicks: 2, impressions: 8, ctr: 0.25 },
        { key: "can", clicks: 1, impressions: 7, ctr: 1 / 7 },
      ],
    });
    const response = await call(`dimension=country&search_type=${searchType}&limit=1`);
    expect(response.status).toBe(200);
    expect(mocks.live).toHaveBeenCalledExactlyOnceWith({
      projectId: "project",
      property: "sc-domain:example.com",
      searchType,
      dimension: "country",
      signal: expect.any(AbortSignal),
      window: { start: "2026-05-18", end: "2026-05-19" },
    });
    expect(await response.json()).toMatchObject({
      search_type: searchType,
      source: "live",
      rows: [{ key: "usa", clicks: 2, impressions: 8, ctr: 0.25 }],
      totals: { clicks: 3 },
      result: { next_offset: 1 },
    });
  },
);

it("returns the standard validation problem for query and position", async () => {
  const response = await call("query=example&position=1");
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    type: "https://bisibility.com/problems/validation_failed",
    errors: { formErrors: [expect.stringMatching(/query.*position/)] },
  });
});

it("rejects page offsets above 10,000 before querying rows", async () => {
  const response = await call("dimension=page&offset=10001");
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    errors: { fieldErrors: { offset: [expect.stringContaining("10000")] } },
  });
  expect(mocks.pages).not.toHaveBeenCalled();
});

it("accepts the maximum offset and returns no continuation beyond it", async () => {
  mocks.pages.mockResolvedValue([
    { page: "https://example.com/a", clicks: 2n, impressions: 10n, previousClicks: 0n },
    { page: "https://example.com/b", clicks: 1n, impressions: 5n, previousClicks: 0n },
  ]);
  const response = await call("dimension=page&limit=1&offset=10000");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    rows: [{ key: "https://example.com/a" }],
    result: { next_offset: null },
  });
});

it("enforces read scope before dispatch", async () => {
  mocks.auth.mockResolvedValue({ ...auth, apiKey: { ...auth.apiKey, scopes: [] } });
  expect((await call("dimension=device")).status).toBe(403);
  expect(mocks.live).not.toHaveBeenCalled();
});

it.each([
  ["needs_reauth", 422, "provider_unavailable"],
  ["activation_required", 403, "activation-required"],
  ["rate_limited", 429, "rate_limited"],
  ["unavailable", 404, "provider_unavailable"],
])("maps the live %s state", async (status, httpStatus, problem) => {
  mocks.live.mockResolvedValue({ status });
  const response = await call("dimension=device");
  expect(response.status).toBe(httpStatus);
  expect(await response.json()).toMatchObject({
    type: `https://bisibility.com/problems/${problem}`,
  });
});

it("maps a live deadline failure to a provider problem", async () => {
  mocks.live.mockRejectedValue(new DOMException("Deadline reached", "TimeoutError"));
  const response = await call("dimension=device");
  expect(response.status).toBe(504);
  expect(await response.json()).toMatchObject({
    type: "https://bisibility.com/problems/provider_unavailable",
  });
});
