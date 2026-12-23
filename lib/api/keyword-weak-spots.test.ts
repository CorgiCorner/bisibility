import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiContext } from "./context";
import { getKeywordResearch } from "./keyword-research";
import { postKeywordWeakSpots } from "./keyword-weak-spots";

const mocks = vi.hoisted(() => ({ find: vi.fn(), research: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/keyword-research/service", () => ({
  fetchKeywordMetrics: vi.fn(),
  researchKeywords: mocks.research,
}));
vi.mock("@/lib/keyword-research/weak-spots-service", () => ({ findKeywordWeakSpots: mocks.find }));

const projectId = "prj_a00000000000000000000000";

function context(resource: string, search = "", body?: unknown) {
  const url = new URL(`https://example.com/api/v1/projects/${projectId}/${resource}${search}`);
  return {
    auth: { project: { id: "project_1", publicId: projectId } },
    headers: new Headers({ "RateLimit-Remaining": "99" }),
    instance: "urn:test",
    origin: { source: "api", surface: "programmatic" },
    req: new Request(url, { body: JSON.stringify(body), method: "POST" }),
    url,
  } as ApiContext;
}

beforeEach(() => vi.clearAllMocks());

describe("weak spots handler", () => {
  it.each([
    ["no_source", 404],
    ["budget_exhausted", 429],
    ["rate_limited", 429],
    ["in_progress", 429],
    ["unsupported_location", 422],
    ["needs_reauth", 422],
    ["cost_limit_exceeded", 422],
    ["payment_quote_expired", 409],
    ["insufficient_credits", 402],
    ["own_credentials_required", 403],
    ["provider_error", 502],
  ])("maps %s to %i", async (reason, status) => {
    mocks.find.mockResolvedValue({ ok: false, reason, resetAt: Date.now() + 5_000 });
    const response = await postKeywordWeakSpots(
      context("keyword-weak-spots", "", { keywords: ["rank tracker"] }),
      projectId,
    );
    expect(response.status).toBe(status);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(response.headers.get("ratelimit-remaining")).toBe("99");
  });

  it("does not hide an unexpected error", async () => {
    mocks.find.mockRejectedValue(new Error("unexpected"));
    await expect(
      postKeywordWeakSpots(context("keyword-weak-spots", "", { keywords: ["test"] }), projectId),
    ).rejects.toThrow("unexpected");
  });
});

it("adds stored results to research rows and null to rows that were never checked", async () => {
  const row = {
    alreadyTracked: false,
    competition: null,
    cpcCents: null,
    difficulty: null,
    intent: null,
    monthlyTrend: [],
    searchVolume: null,
    source: "related",
  };
  const result = {
    domain: "example.org",
    domainRank: 0,
    own: false,
    position: 1,
    title: null,
    url: null,
  };
  mocks.research.mockResolvedValue({
    cached: true,
    connections: [],
    costCents: 0,
    fetchedAt: "2026-12-21T12:00:00.000Z",
    ok: true,
    provider: "DataForSEO",
    rows: [
      {
        ...row,
        keyword: "red shoes",
        serpStrength: { checkedAt: "2026-12-20T12:00:00.000Z", results: [result] },
      },
      { ...row, keyword: "blue shoes" },
    ],
    sources: [],
  });
  const response = await getKeywordResearch(context("keyword-research", "?seed=shoes"), projectId);
  const { rows } = await response.json();
  expect(rows.map((item: { serp_strength: unknown }) => item.serp_strength)).toEqual([
    {
      checked_at: "2026-12-20T12:00:00.000Z",
      results: [
        {
          domain: "example.org",
          domain_rank: 0,
          own: false,
          position: 1,
          title: null,
          url: null,
        },
      ],
    },
    null,
  ]);
});
