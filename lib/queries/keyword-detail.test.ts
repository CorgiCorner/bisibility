import { capturedObservationSelect } from "@/lib/observation/select";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { recordedFixture } from "@/lib/rank-measurements/recorded-fixtures";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { keywordLocationRelation } from "./keyword-location-test-fixtures";
import type { Metrics } from "./keyword-metrics";
import { getKeywordDetail } from "./keywords";

const mocks = vi.hoisted(() => ({
  fetchKeywordMetrics: vi.fn(),
  fetchProjectKeywordMetrics: vi.fn(),
  fetchProjectKeywordTraffic: vi.fn(),
  getKeywordTraffic: vi.fn(),
  resolveExpectedUrlForKeyword: vi.fn(),
  requestAccess: vi.fn(),
  fetchExpectedDocument: vi.fn(),
  prisma: {
    keyword: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
    rankCheck: { aggregate: vi.fn() },
    urlPresence: { findUnique: vi.fn() },
  },
  project: {
    domain: "example.com",
    id: "project_1",
    name: "Example",
    ownerId: "user_1",
    publicId: "prj_a00000000000000000000000",
  },
  requireReadableProject: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/expected-url/keyword", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/expected-url/keyword")>()),
  resolveExpectedUrlForKeyword: mocks.resolveExpectedUrlForKeyword,
}));
vi.mock("@/lib/expected-url/public-document-fetch", () => ({
  fetchPublicDocument: mocks.fetchExpectedDocument,
}));
vi.mock("@/lib/operations/access-extension", () => ({ assertRequestAccess: mocks.requestAccess }));
vi.mock("./_auth", () => ({
  requireReadableProject: mocks.requireReadableProject,
}));
vi.mock("./keyword-metrics-query", () => ({
  fetchKeywordMetrics: mocks.fetchKeywordMetrics,
  fetchProjectKeywordMetrics: mocks.fetchProjectKeywordMetrics,
}));
vi.mock("./keyword-traffic", () => ({
  fetchProjectKeywordTraffic: mocks.fetchProjectKeywordTraffic,
  getKeywordTraffic: mocks.getKeywordTraffic,
}));

const rankCheckSelect = {
  checkedAt: true,
  degradedToCountry: true,
  errorCode: true,
  expectedUrlAtCheck: true,
  id: true,
  normalizationVersion: true,
  observationRun: { select: capturedObservationSelect },
  position: true,
  provider: true,
  previousPosition: true,
  rankingUrl: true,
  requestedDepth: true,
  status: true,
};
const detailRankChecks = {
  orderBy: { checkedAt: "desc" },
  select: rankCheckSelect,
  take: 90,
  where: { status: { not: "deferred" } },
};
const noMetrics = (overrides: Partial<Metrics> = {}): Metrics => ({
  cpc: null,
  difficulty: null,
  serpFeatures: [],
  volume: null,
  ...overrides,
});

function rankCheck(overrides: Record<string, unknown> = {}) {
  const at =
    overrides.checkedAt instanceof Date
      ? overrides.checkedAt
      : new Date("2026-06-20T08:00:00.000Z");
  const position = "position" in overrides ? (overrides.position as number | null) : 7;
  return {
    ...recordedFixture(position, { observedAt: at, recordedAt: at }),
    id: "check_1",
    normalizationVersion: "v2",
    previousPosition: null,
    rankingUrl: "https://example.com/old",
    requestedDepth: 100,
    status: "completed",
    ...overrides,
  };
}

function keyword(overrides: Record<string, unknown> = {}) {
  return {
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    device: "desktop",
    id: "keyword_1",
    location: "United States",
    locationRef: keywordLocationRelation,
    project: { defaults: null, domain: "example.com", providerConnections: [] },
    publicId: "kw_d00000000000000000000000",
    rankChecks: [],
    schedule: {
      cronExpression: null,
      frequency: "daily",
      jitterMinutes: 60,
      lastCheckedAt: new Date("2026-06-27T08:00:00.000Z"),
      nextCheckAt: new Date("2026-06-28T08:00:00.000Z"),
      timezone: "UTC",
    },
    tags: [{ tag: { name: "Product" } }],
    targetUrl: "https://example.com/target",
    text: "rank tracker",
    ...overrides,
  };
}

describe("keyword detail query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requestAccess.mockReset();
    mocks.fetchExpectedDocument.mockReset();
    mocks.fetchKeywordMetrics.mockResolvedValue(noMetrics());
    mocks.getKeywordTraffic.mockResolvedValue({
      hasAnalyticsConnection: false,
      pages: [],
      query: null,
    });
    mocks.requireReadableProject.mockResolvedValue({ project: mocks.project });
    mocks.prisma.keyword.findFirst.mockResolvedValue(null);
    mocks.prisma.keyword.findMany.mockResolvedValue([]);
    mocks.resolveExpectedUrlForKeyword.mockResolvedValue({ source: null, url: null });
    mocks.prisma.rankCheck.aggregate.mockResolvedValue({
      _min: { position: null },
    });
    mocks.prisma.urlPresence.findUnique.mockResolvedValue(null);
  });

  it("loads a single keyword and maps real rank history plus enrichment metrics", async () => {
    mocks.fetchKeywordMetrics.mockResolvedValueOnce(
      noMetrics({
        cpc: 2.4,
        difficulty: 42,
        serpFeatures: ["featured", "image", "paa"],
        volume: 18100,
      }),
    );
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({
        rankChecks: [
          rankCheck({
            checkedAt: new Date("2026-06-27T08:00:00.000Z"),
            id: "check_latest",
            position: 4,
            previousPosition: 7,
            rankingUrl: "https://example.com/current",
          }),
          rankCheck({ id: "check_old" }),
        ],
      }),
    );

    const detail = await getKeywordDetail(
      "prj_a00000000000000000000000",
      "kw_d00000000000000000000000",
    );

    expect(mocks.prisma.keyword.findFirst).toHaveBeenCalledWith({
      include: expect.objectContaining({ rankChecks: detailRankChecks }),
      where: {
        projectId: "project_1",
        publicId: "kw_d00000000000000000000000",
      },
    });
    expect(mocks.prisma.keyword.findMany).not.toHaveBeenCalled();
    expect(mocks.fetchKeywordMetrics).toHaveBeenCalledWith("keyword_1", 90);
    expect(mocks.getKeywordTraffic).toHaveBeenCalledWith("project_1", "keyword_1", {
      rankingUrl: "https://example.com/current",
      targetUrl: "https://example.com/target",
    });
    expect(detail).toMatchObject({
      checkState: "ranked",
      cpc: "2.40",
      cpcKnown: true,
      difficulty: 42,
      difficultyKnown: true,
      hasRankData: true,
      position: 4,
      positionBaseline: 7,
      previousPosition: 7,
      providerConnected: false,
      rankingPages: 2,
      volume: 18100,
      volumeKnown: true,
    });
    expect(detail?.positionHistory.map((point) => point.position)).toEqual([7, 4]);
    expect(detail?.rankingUrlHistory.map((event) => event.url)).toEqual([
      "https://example.com/old",
      "https://example.com/current",
    ]);
    expect(detail?.serpFeatures.sort()).toEqual(["featured", "image", "paa"]);
  });

  it("returns stored keyword detail and canonical target without a document fetch when request access is missing", async () => {
    const row = keyword({ projectId: mocks.project.id, targetUrl: null });
    mocks.prisma.keyword.findFirst.mockResolvedValue(row);
    mocks.prisma.keyword.findUnique.mockResolvedValue(row);
    mocks.prisma.keyword.findMany.mockResolvedValue([
      { locationRef: keywordLocationRelation, targetUrl: "https://example.com/canonical" },
    ]);
    const { resolveExpectedUrlForKeyword } = await vi.importActual<
      typeof import("@/lib/expected-url/keyword")
    >("@/lib/expected-url/keyword");
    mocks.resolveExpectedUrlForKeyword.mockImplementationOnce(resolveExpectedUrlForKeyword);
    mocks.requestAccess.mockRejectedValueOnce(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    const detail = await getKeywordDetail(mocks.project.publicId, row.publicId);
    expect(detail).toMatchObject({
      keyword: row.text,
      expectedUrl: "https://example.com/canonical",
    });
    expect(mocks.fetchExpectedDocument).toHaveBeenCalledTimes(0);
    expect(mocks.requestAccess).toHaveBeenCalledExactlyOnceWith(mocks.project.id);
  });

  it("still uses a cached document for keyword detail without request access without another request", async () => {
    const row = keyword({ projectId: mocks.project.id, targetUrl: null });
    mocks.prisma.keyword.findFirst.mockResolvedValue(row);
    mocks.prisma.keyword.findUnique.mockResolvedValue(row);
    mocks.prisma.keyword.findMany.mockResolvedValue([
      { locationRef: keywordLocationRelation, targetUrl: "https://example.com/cached" },
    ]);
    mocks.fetchExpectedDocument.mockResolvedValueOnce({
      url: "https://example.com/cached",
      body: '<link rel="alternate" hreflang="x-default" href="/alternate">',
    });
    const { resolveExpectedUrlForKeyword } = await vi.importActual<
      typeof import("@/lib/expected-url/keyword")
    >("@/lib/expected-url/keyword");
    mocks.resolveExpectedUrlForKeyword
      .mockImplementationOnce(resolveExpectedUrlForKeyword)
      .mockImplementationOnce(resolveExpectedUrlForKeyword);
    mocks.requestAccess
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new OperationAccessDeniedError({ reason: "activation_required" }));
    const detail = { keyword: row.text, expectedUrl: "https://example.com/alternate" };
    await expect(getKeywordDetail(mocks.project.publicId, row.publicId)).resolves.toMatchObject(
      detail,
    );
    await expect(getKeywordDetail(mocks.project.publicId, row.publicId)).resolves.toMatchObject(
      detail,
    );
    expect(mocks.requestAccess).toHaveBeenCalledTimes(1);
    expect(mocks.fetchExpectedDocument).toHaveBeenCalledTimes(1);
  });

  it("keeps a keyword pending when it has no completed rank checks", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(keyword());
    const detail = await getKeywordDetail(
      "prj_a00000000000000000000000",
      "kw_d00000000000000000000000",
    );
    expect(detail).toMatchObject({
      checkState: "never_checked",
      cpc: "0.00",
      cpcKnown: false,
      difficulty: 0,
      difficultyKnown: false,
      hasRankData: false,
      positionHistory: [],
      rankingUrlHistory: [],
      volume: 0,
      volumeKnown: false,
    });
  });

  it("exposes whether a connected SERP provider can run the first check", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({
        project: {
          defaults: null,
          domain: "example.com",
          providerConnections: [{ id: "provider_1" }],
        },
      }),
    );

    await expect(
      getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
    ).resolves.toMatchObject({
      providerConnected: true,
    });
  });

  it("does not invent a position when a completed check finds no result in the tracked depth", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({
        rankChecks: [rankCheck({ position: null, rankingUrl: null })],
      }),
    );

    const detail = await getKeywordDetail(
      "prj_a00000000000000000000000",
      "kw_d00000000000000000000000",
    );

    expect(detail).toMatchObject({
      checkState: "not_ranked",
      hasRankData: true,
      position: 101,
      positionHistory: [],
      rankingUrlHistory: [],
      sparkline: [],
    });
  });

  it.each(["captured scope", "depth coverage"])(
    "keeps a completed null result unknown without %s proof",
    async (missing) => {
      mocks.prisma.keyword.findFirst.mockResolvedValue(
        keyword({ rankChecks: [rankCheck({ position: null, rankingUrl: null })] }),
      );
      await expect(
        getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
      ).resolves.toMatchObject({ checkState: "not_ranked", hasRankData: true });
      mocks.prisma.rankCheck.aggregate.mockClear();
      const check = rankCheck({
        position: null,
        rankingUrl: null,
        ...(missing === "captured scope" ? { observationRun: null } : {}),
      });
      const observation = check.observationRun;
      if (missing !== "captured scope") {
        if (!observation) throw new Error("Captured query fixture required");
        const policy = observation.requestPolicy;
        observation.requestPolicy = {
          ...policy,
          evidence: { ...policy.evidence, completeThrough: { organic_result: null } },
        };
      }
      mocks.prisma.keyword.findFirst.mockResolvedValue(keyword({ rankChecks: [check] }));
      await expect(
        getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
      ).resolves.toMatchObject({ checkState: "unknown", bestPosition: null, positionHistory: [] });
      expect(mocks.prisma.rankCheck.aggregate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["running", "running"],
    ["failed", "failed"],
  ] as const)("maps a %s attempt without a position to %s", async (status, checkState) => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({
        rankChecks: [rankCheck({ position: null, rankingUrl: null, status })],
      }),
    );

    await expect(
      getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
    ).resolves.toMatchObject({
      checkState,
      hasRankData: false,
      lastCheckStatus: status,
    });
  });

  it("rejects legacy numeric detail ids without querying keyword rows", async () => {
    await expect(getKeywordDetail("prj_a00000000000000000000000", "2")).resolves.toBeNull();

    expect(mocks.prisma.keyword.findFirst).not.toHaveBeenCalled();
    expect(mocks.prisma.keyword.findMany).not.toHaveBeenCalled();
  });

  it("keeps the all-time best position outside the detail check window", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({ rankChecks: [rankCheck({ position: 4 })] }),
    );
    mocks.prisma.rankCheck.aggregate.mockResolvedValueOnce({
      _min: { position: 2 },
    });
    await expect(
      getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
    ).resolves.toMatchObject({
      bestPosition: 2,
      position: 4,
    });
    expect(mocks.prisma.rankCheck.aggregate).toHaveBeenCalledWith({
      _min: { position: true },
      where: {
        keywordId: "keyword_1",
        normalizationVersion: "v2",
        position: { not: null },
        requestedDepth: 100,
        status: "completed",
      },
    });
  });

  it("does not aggregate best position when the current completed check is incomparable", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(
      keyword({
        rankChecks: [
          rankCheck({
            normalizationVersion: null,
          }),
        ],
      }),
    );

    await expect(
      getKeywordDetail("prj_a00000000000000000000000", "kw_d00000000000000000000000"),
    ).resolves.toMatchObject({
      bestPosition: null,
    });
    expect(mocks.prisma.rankCheck.aggregate).not.toHaveBeenCalled();
  });

  it("exposes keyword traffic detail data", async () => {
    mocks.prisma.keyword.findFirst.mockResolvedValue(keyword({ rankChecks: [rankCheck()] }));
    mocks.getKeywordTraffic.mockResolvedValueOnce({
      hasAnalyticsConnection: true,
      pages: [
        {
          date: new Date("2026-06-30T00:00:00.000Z"),
          path: "/target",
          provider: "ga4",
        },
      ],
      query: {
        clicks: 32,
        ctr: 0.08,
        date: new Date("2026-06-30T00:00:00.000Z"),
        impressions: 400,
        position: 6.2,
        provider: "gsc",
        windowDays: 28,
      },
    });

    const detail = await getKeywordDetail(
      "prj_a00000000000000000000000",
      "kw_d00000000000000000000000",
    );

    expect(detail).toMatchObject({
      clicks: 32,
      ctr: 0.08,
      impressions: 400,
      traffic: {
        hasAnalyticsConnection: true,
        pages: [{ path: "/target", provider: "ga4" }],
      },
    });
  });
});
