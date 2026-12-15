import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { discoverOrganicCompetitors } from "./discover";
import { readCachedOrganicCompetitors } from "./discovery-market";

const mocks = vi.hoisted(() => ({
  getProvider: vi.fn(),
  paidCall: vi.fn(),
  prisma: {
    location: { findUnique: vi.fn() },
    project: { findFirst: vi.fn() },
    providerConnection: { findUnique: vi.fn() },
    providerLookupCache: { findUnique: vi.fn() },
  },
  readCache: vi.fn(),
  withCache: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/provider-lookups/paid-call-budget", () => ({
  preflightProviderBudget: async () => undefined,
}));
vi.mock("@/lib/providers/crypto", () => ({ getPurposeSecretKeys: () => [Buffer.alloc(32, 9)] }));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/providers/registry", () => ({ getSerpProvider: mocks.getProvider }));
vi.mock("@/lib/provider-lookups/cache", () => ({
  readProviderLookupCache: mocks.readCache,
  withProviderLookupCache: mocks.withCache,
}));
vi.mock("@/lib/provider-lookups/paid-call", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/provider-lookups/paid-call")>()),
  paidProviderCall: mocks.paidCall,
}));

const connection = {
  credentialSource: "own" as const,
  credentialsEncrypted: "encrypted",
  id: "connection_1",
  provider: "dataforseo",
  publicId: "conn_a00000000000000000000000",
  updatedAt: new Date("2026-07-01T00:00:00.000Z"),
};

const project = {
  domain: "acme.com",
  id: "project_1",
  lookupCacheTtlSeconds: null,
  ownerId: "owner_1",
  providerConnections: [connection],
  publicId: "prj_1",
};

const provider = {
  fetchDomainRankOverview: vi.fn(),
  fetchHistoricalRankOverview: vi.fn(),
  fetchOrganicCompetitors: vi.fn(),
  fetchRankedKeywords: vi.fn(),
  fetchRelevantPages: vi.fn(),
  id: "dataforseo",
  label: "DataForSEO",
  payment: { basis: "provider_cost" as const, unit: { kind: "currency" as const, code: "USD" } },
};

const sampleRows = [
  {
    avgPosition: 10.2,
    domain: "rival.io",
    estimatedTraffic: 4200,
    etv: 4200,
    intersections: 95,
    organicKeywords: 510,
    visibilityOverlapPct: 28.4,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getProvider.mockReturnValue(provider);
  mocks.prisma.project.findFirst.mockResolvedValue(project);
  mocks.prisma.providerConnection.findUnique.mockResolvedValue({
    ...connection,
    enabled: true,
    project: { ownerId: project.ownerId },
    projectId: project.id,
    rates: [],
    status: "connected",
  });
  mocks.readCache.mockResolvedValue(null);
  mocks.withCache.mockImplementation(
    async ({
      fresh,
      load,
      read,
    }: {
      fresh?: boolean;
      load: () => Promise<unknown>;
      read?: () => Promise<unknown>;
    }) => {
      const hit = fresh ? null : await read?.();
      if (hit) return { cached: true, status: "success", value: hit };
      return { cached: false, status: "success", value: await load() };
    },
  );
});

describe("discoverOrganicCompetitors", () => {
  it("quotes estimateOnly using competitors_domain pricing without provider I/O", async () => {
    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { estimateOnly: true, limit: 50, target: "acme.com" },
    );

    expect(out).toMatchObject({
      cached: false,
      costCents: 1.8,
      estimate: true,
      estimatedCostCents: 1.8,
      ok: true,
      provider: "dataforseo",
      target: "acme.com",
    });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("reuses cached competitor rows without calling paidProviderCall", async () => {
    mocks.readCache.mockResolvedValue({
      costCents: 1.5,
      fetchedAt: "2026-07-24T12:00:00.000Z",
      rows: sampleRows,
      totalCount: 1,
    });

    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { limit: 25, target: "acme.com" },
    );

    expect(out).toMatchObject({
      cached: true,
      costCents: 0,
      ok: true,
      rows: sampleRows,
      target: "acme.com",
      totalCount: 1,
    });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("runs a live provider lookup on cache miss and returns rows", async () => {
    mocks.paidCall.mockResolvedValue({ costCents: 1.5, rows: sampleRows, totalCount: 1 });

    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { limit: 25, target: "acme.com" },
    );

    expect(out).toMatchObject({
      cached: false,
      costCents: 1.5,
      ok: true,
      rows: sampleRows,
      target: "acme.com",
      totalCount: 1,
    });
    expect(mocks.paidCall).toHaveBeenCalledTimes(1);
  });

  it("returns payment_quote_required when requirePayment is true without acceptedPayment", async () => {
    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { limit: 25, requirePayment: true, target: "acme.com" },
    );

    expect(out).toMatchObject({ ok: false, reason: "payment_quote_required" });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("re-reads readProviderLookupCache inside withProviderLookupCache after lock contention", async () => {
    mocks.readCache.mockResolvedValueOnce(null).mockResolvedValueOnce({
      costCents: 1.5,
      fetchedAt: "2026-07-24T12:00:00.000Z",
      rows: sampleRows,
      totalCount: 1,
    });
    mocks.withCache.mockImplementation(async ({ read }: { read: () => Promise<unknown> }) => ({
      cached: true,
      status: "success",
      value: await read(),
    }));

    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { limit: 25, target: "acme.com" },
    );
    expect(out).toMatchObject({ cached: true, costCents: 0, ok: true, rows: sampleRows });
    expect(mocks.readCache).toHaveBeenCalledTimes(2);
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("resolves non-US market from locationId and recomputes visibilityOverlapPct on cache hit", async () => {
    mocks.prisma.location.findUnique.mockResolvedValue({
      cityName: null,
      countryCode: "PL",
      gl: "pl",
      hl: "pl",
      kind: "country",
      primaryGeoCode: 2616,
      regionName: null,
    });
    mocks.readCache.mockResolvedValue({
      costCents: 1.5,
      fetchedAt: "2026-07-24T12:00:00.000Z",
      rows: sampleRows,
      totalCount: 1,
    });

    const out = await discoverOrganicCompetitors(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      { limit: 25, locationId: "loc_pl", target: "acme.com", targetKeywordsCount: 200 },
    );

    expect(mocks.readCache).toHaveBeenCalledWith(
      "comp:v1:project_1:dataforseo:acme.com:2616:pl:25",
    );
    expect(out).toMatchObject({
      cached: true,
      ok: true,
      rows: [expect.objectContaining({ visibilityOverlapPct: 47.5 })],
    });
  });

  it("normalizes www targets in readCachedOrganicCompetitors and rejects unsupported markets", async () => {
    mocks.prisma.location.findUnique.mockResolvedValue(null);
    await expect(
      readCachedOrganicCompetitors({
        locationId: "loc_missing",
        projectId: "project_1",
        target: "www.acme.com",
      }),
    ).resolves.toBeNull();
    await expect(
      discoverOrganicCompetitors(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        { limit: 25, locationId: "loc_missing", target: "acme.com" },
      ),
    ).resolves.toMatchObject({ ok: false, reason: "unsupported_location" });
    await expect(
      discoverOrganicCompetitors(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        { languageCode: "en", limit: 25, locationCode: 2724, target: "acme.com" },
      ),
    ).resolves.toMatchObject({ ok: false, reason: "unsupported_location" });

    mocks.readCache.mockResolvedValue({
      costCents: 1,
      fetchedAt: "2026-07-24T12:00:00.000Z",
      rows: sampleRows,
      totalCount: 1,
    });
    await expect(
      readCachedOrganicCompetitors({
        languageCode: "en",
        limit: 25,
        locationCode: 2840,
        projectId: "project_1",
        target: "www.acme.com",
      }),
    ).resolves.toMatchObject({ rows: sampleRows });
    expect(mocks.readCache).toHaveBeenCalledWith(
      "comp:v1:project_1:dataforseo:acme.com:2840:en:25",
    );

    mocks.readCache.mockClear();
    await expect(
      readCachedOrganicCompetitors({
        languageCode: "no",
        limit: 25,
        locationCode: 2578,
        projectId: "project_1",
        target: "acme.com",
      }),
    ).resolves.toMatchObject({ languageCode: "nb", locationCode: 2578, rows: sampleRows });
    expect(mocks.readCache).toHaveBeenCalledWith(
      "comp:v1:project_1:dataforseo:acme.com:2578:nb:25",
    );

    mocks.readCache.mockClear();
    mocks.prisma.location.findUnique.mockResolvedValue({
      cityName: "Warsaw",
      countryCode: "PL",
      gl: "pl",
      hl: "pl",
      kind: "city",
      primaryGeoCode: 1011419,
      regionName: null,
    });
    await expect(
      readCachedOrganicCompetitors({
        limit: 25,
        locationId: "loc_warsaw",
        projectId: "project_1",
        target: "acme.com",
      }),
    ).resolves.toMatchObject({ languageCode: "pl", locationCode: 2616, rows: sampleRows });
    expect(mocks.readCache).toHaveBeenCalledWith(
      "comp:v1:project_1:dataforseo:acme.com:2616:pl:25",
    );
  });
});
