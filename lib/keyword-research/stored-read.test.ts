import { beforeEach, describe, expect, it, vi } from "vitest";
import { findStoredKeywordResearch, listStoredKeywordResearch } from "./stored-read";

const mocks = vi.hoisted(() => ({ checks: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    keywordResearchSnapshot: { findMany: mocks.findMany, findUnique: mocks.findUnique },
    keywordSerpCheck: { findMany: mocks.checks },
  },
}));
vi.mock("@/lib/providers/registry", () => {
  throw new Error("stored reads must not load providers");
});
vi.mock("@/lib/provider-lookups/cache", () => {
  throw new Error("stored reads must not load caches");
});
vi.mock("@/lib/provider-lookups/paid-call", () => {
  throw new Error("stored reads must not load paid calls");
});
vi.mock("@/lib/provider-rates/connection-context", () => {
  throw new Error("stored reads must not load rate context");
});
vi.mock("./cache", () => {
  throw new Error("stored reads must not load keyword cache helpers");
});
vi.mock("./context", () => {
  throw new Error("stored reads must not load provider-aware context");
});
vi.mock("./source-call", () => {
  throw new Error("stored reads must not load source calls");
});

const snapshot = {
  countryCode: "US",
  fetchedAt: new Date("2026-08-01T12:00:00.000Z"),
  freshUntil: new Date("2026-08-31T12:00:00.000Z"),
  includeClickstream: false,
  languageCode: "en",
  mode: "ideas",
  provider: "Stored provider",
  requestKey: "a".repeat(64),
  resultLimit: 100,
  rows: [
    {
      competition: null,
      cpcCents: null,
      difficulty: null,
      intent: null,
      keyword: "Saved keyword",
      monthlyTrend: [],
      searchVolume: null,
      source: "idea",
    },
  ],
  seed: "seed",
  sources: [{ cached: true, costCents: 0, returned: 1, source: "idea", status: "ok" }],
  updatedAt: new Date("2026-08-02T12:00:00.000Z"),
  project: {
    keywords: [{ locationRef: { canonicalKey: "US" }, text: "Saved keyword" }],
    savedKeywords: [{ countryCode: "US", languageCode: "en", normalizedText: "saved keyword" }],
  },
};

describe("stored keyword research", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checks.mockResolvedValue([]);
    mocks.findUnique.mockResolvedValue(snapshot);
    mocks.findMany.mockResolvedValue([snapshot]);
  });

  it("reads a stale envelope without providers and recalculates current flags", async () => {
    await expect(
      findStoredKeywordResearch({
        now: new Date("2026-09-10T12:00:00.000Z"),
        projectId: "project_1",
        requestKey: snapshot.requestKey,
      }),
    ).resolves.toMatchObject({
      costCents: 0,
      savedAt: "2026-08-02T12:00:00.000Z",
      stale: true,
      rows: [{ alreadySaved: true, alreadyTracked: true }],
    });
  });

  it("adds stored result pages to matching rows with one query scoped to the project", async () => {
    mocks.findUnique.mockResolvedValue({
      ...snapshot,
      project: { ...snapshot.project, domain: "example.com" },
      rows: ["Saved  Keyword", "never checked", "third"].map((keyword) => ({
        ...snapshot.rows[0],
        keyword,
      })),
    });
    const result = { domainRank: 0, position: 1, title: "Title", url: "https://blog.example.com/" };
    mocks.checks.mockResolvedValue([
      {
        checkedAt: new Date("2026-08-01T12:00:00.000Z"),
        normalizedKeyword: "saved keyword",
        results: [{ ...result, domain: "blog.example.com", rankChecked: true }],
      },
    ]);
    const stored = await findStoredKeywordResearch({
      projectId: "project_1",
      requestKey: snapshot.requestKey,
    });
    expect(stored?.rows.map((row) => row.serpStrength)).toEqual([
      {
        checkedAt: "2026-08-01T12:00:00.000Z",
        results: [{ ...result, domain: "blog.example.com", own: true }],
      },
      undefined,
      undefined,
    ]);
    expect(stored?.rows[1]).not.toHaveProperty("serpStrength");
    expect(mocks.checks).toHaveBeenCalledOnce();
    expect(mocks.checks.mock.calls[0][0].where).toEqual({
      countryCode: "US",
      languageCode: "en",
      normalizedKeyword: { in: ["saved keyword", "never checked", "third"] },
      projectId: "project_1",
    });
  });

  it("still returns the research when the stored result pages cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    mocks.checks.mockRejectedValue(new Error("database"));
    await expect(
      findStoredKeywordResearch({ projectId: "project_1", requestKey: snapshot.requestKey }),
    ).resolves.toMatchObject({ rows: [{ keyword: "Saved keyword" }] });
  });

  it("keeps the retained tracked seed out of the visible suggestions", async () => {
    mocks.findUnique.mockResolvedValue({
      ...snapshot,
      rows: [...snapshot.rows, { ...snapshot.rows[0], keyword: "seed", _trackedSeed: true }],
    });
    const result = await findStoredKeywordResearch({
      projectId: "project_1",
      requestKey: snapshot.requestKey,
    });
    expect(result?.rows.map((row) => row.keyword)).toEqual(["Saved keyword"]);
  });

  it("returns null for an unknown request and metadata without snapshot IDs", async () => {
    mocks.findUnique.mockResolvedValue(null);
    await expect(
      findStoredKeywordResearch({ projectId: "project_1", requestKey: snapshot.requestKey }),
    ).resolves.toBeNull();
    await expect(listStoredKeywordResearch({ projectId: "project_1" })).resolves.toEqual([
      expect.objectContaining({ requestKey: snapshot.requestKey, seed: "seed" }),
    ]);
  });

  it("lists saved research with fractional provider costs throughout its freshness window", async () => {
    mocks.findMany.mockResolvedValue([
      { ...snapshot, sources: [{ ...snapshot.sources[0], costCents: 1.01 }] },
    ]);

    await expect(
      listStoredKeywordResearch({
        now: new Date("2026-08-30T12:00:00.000Z"),
        projectId: "project_1",
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        freshUntil: "2026-08-31T12:00:00.000Z",
        requestKey: snapshot.requestKey,
        seed: "seed",
        stale: false,
      }),
    ]);
  });

  it("reads saved rows without charging again or rounding fractional source costs", async () => {
    mocks.findUnique.mockResolvedValue({
      ...snapshot,
      sources: [{ ...snapshot.sources[0], costCents: 1.01 }],
    });

    await expect(
      findStoredKeywordResearch({ projectId: "project_1", requestKey: snapshot.requestKey }),
    ).resolves.toMatchObject({
      cached: true,
      costCents: 0,
      rows: [{ keyword: "Saved keyword", alreadySaved: true, alreadyTracked: true }],
      sources: [{ costCents: 1.01 }],
    });
  });

  it.each(["1.01", Number.NaN, Number.POSITIVE_INFINITY])(
    "still rejects invalid stored source costs (%s)",
    async (costCents) => {
      const invalidSnapshot = {
        ...snapshot,
        sources: [{ ...snapshot.sources[0], costCents }],
      };
      mocks.findMany.mockResolvedValue([invalidSnapshot]);
      mocks.findUnique.mockResolvedValue(invalidSnapshot);

      await expect(listStoredKeywordResearch({ projectId: "project_1" })).resolves.toEqual([]);
      await expect(
        findStoredKeywordResearch({ projectId: "project_1", requestKey: snapshot.requestKey }),
      ).resolves.toBeNull();
    },
  );
});
