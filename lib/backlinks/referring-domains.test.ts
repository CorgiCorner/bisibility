import { ProviderLookupSignal } from "@/lib/provider-lookups/paid-call";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BacklinksSnapshotExpiredError } from "./errors";
import { loadReferringDomains } from "./referring-domains";
import { backlinksSnapshotReference } from "./snapshot-reference";

const mocks = vi.hoisted(() => ({
  getProvider: vi.fn(),
  invalidateCache: vi.fn(),
  paidCall: vi.fn(),
  prisma: {
    backlinkSnapshot: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    project: { findFirst: vi.fn() },
    providerConnection: { findUnique: vi.fn() },
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/provider-lookups/paid-call-budget", () => ({
  preflightProviderBudget: async () => undefined,
}));
vi.mock("@/lib/providers/crypto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/crypto")>()),
  getPurposeSecretKeys: () => [Buffer.alloc(32, 9)],
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/providers/registry", () => ({ getSerpProvider: mocks.getProvider }));
vi.mock("./cache", () => ({ invalidateBacklinksCache: mocks.invalidateCache }));
vi.mock("@/lib/provider-lookups/paid-call", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/provider-lookups/paid-call")>()),
  paidProviderCall: mocks.paidCall,
}));

const baseDomain = {
  backlinks: 5,
  dofollowBacklinks: 4,
  domain: "alpha.example",
  firstSeen: "2026-05-01",
  lostAt: null,
  rank: 78,
  referringPages: 3,
  spamScore: 2,
};

const provider = {
  fetchBacklinksHistory: vi.fn(),
  fetchBacklinksRows: vi.fn(),
  fetchBacklinksSummary: vi.fn(),
  fetchReferringDomains: vi.fn(),
  id: "dataforseo",
  label: "DataForSEO",
  payment: { basis: "provider_cost" as const, unit: { kind: "currency" as const, code: "USD" } },
};

const project = {
  id: "project_1",
  lookupCacheTtlSeconds: null,
  ownerId: "owner_1",
  providerConnections: [
    {
      credentialSource: "own",
      credentialsEncrypted: "encrypted",
      id: "connection_1",
      provider: "dataforseo",
      publicId: "conn_a00000000000000000000000",
      updatedAt: new Date("2026-07-01T00:00:00.000Z"),
    },
  ],
  publicId: "prj_1",
};

const snapshot = {
  costCents: 5,
  expiresAt: new Date("2099-07-25T12:00:00.000Z"),
  fetchedAt: new Date("2026-07-24T12:00:00.000Z"),
  fetchedRowCount: 100,
  id: "snapshot_1",
  includeSubdomains: true,
  projectId: "project_1",
  publicId: "bls_1",
  referringDomains: null as unknown,
  summary: { _mode: "as_is", _provider: "dataforseo" },
  target: "acme-store.com",
  targetScope: "site",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getProvider.mockReturnValue(provider);
  mocks.prisma.project.findFirst.mockResolvedValue(project);
  mocks.prisma.providerConnection.findUnique.mockResolvedValue({
    ...project.providerConnections[0],
    enabled: true,
    project: { ownerId: project.ownerId },
    projectId: project.id,
    rates: [],
    status: "connected",
  });
  mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({ ...snapshot });
  mocks.prisma.backlinkSnapshot.update.mockResolvedValue({});
  mocks.prisma.backlinkSnapshot.updateMany.mockResolvedValue({ count: 1 });
  mocks.invalidateCache.mockResolvedValue(undefined);
});

describe("loadReferringDomains", () => {
  it("quotes estimateOnly without dispatching a provider call", async () => {
    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        estimateOnly: true,
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        target: "acme-store.com",
        targetScope: "site",
      },
    );

    expect(out).toMatchObject({
      cached: false,
      costCents: 2.76,
      estimate: true,
      estimatedCostCents: 2.76,
      ok: true,
      provider: "dataforseo",
    });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("reuses persisted snapshot referring domains on offset 0 unless forced", async () => {
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      referringDomains: {
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 1,
        rows: [baseDomain],
        totalCount: 42,
      },
    });

    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        target: "acme-store.com",
        targetScope: "site",
      },
    );

    expect(out).toMatchObject({
      cached: true,
      costCents: 0,
      fetchedCount: 1,
      ok: true,
      rows: [baseDomain],
      totalCount: 42,
    });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("merges and deduplicates subsequent pages onto the current snapshot", async () => {
    const updatedAlpha = { ...baseDomain, backlinks: 9, rank: 80 };
    const betaDomain = { ...baseDomain, domain: "beta.example", rank: 65 };
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      referringDomains: {
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 1,
        rows: [baseDomain],
        totalCount: 120,
      },
    });
    mocks.paidCall.mockResolvedValue({
      costCents: 2.76,
      rows: [updatedAlpha, betaDomain],
      totalCount: 120,
    });

    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 100,
        target: "acme-store.com",
        targetScope: "site",
      },
    );

    expect(out).toMatchObject({
      cached: false,
      costCents: 2.76,
      fetchedCount: 2,
      ok: true,
      rows: [updatedAlpha, betaDomain],
      totalCount: 120,
    });
    expect(mocks.prisma.backlinkSnapshot.updateMany).toHaveBeenCalledTimes(2);
    expect(mocks.invalidateCache).toHaveBeenCalledTimes(1);
  });

  it("propagates provider lookup signals cleanly", async () => {
    mocks.paidCall.mockRejectedValue(
      new ProviderLookupSignal({ ok: false, reason: "budget_exhausted" }),
    );
    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        target: "acme-store.com",
        targetScope: "site",
      },
    );
    expect(out).toEqual({ ok: false, reason: "budget_exhausted" });
  });

  it("returns payment_quote_required when requirePayment is true without acceptance", async () => {
    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        requirePayment: true,
        target: "acme-store.com",
        targetScope: "site",
      },
    );
    expect(out).toMatchObject({ ok: false, reason: "payment_quote_required" });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("caches empty rows: [] results on offset 0 without charging twice", async () => {
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      referringDomains: {
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 0,
        hasMore: false,
        nextOffset: 0,
        rows: [],
        totalCount: 0,
      },
    });
    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        target: "acme-store.com",
        targetScope: "site",
      },
    );
    expect(out).toMatchObject({
      cached: true,
      costCents: 0,
      hasMore: false,
      nextOffset: 0,
      ok: true,
      rows: [],
    });
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("throws BacklinksSnapshotExpiredError on invalid or expired snapshotRef and stale offset", async () => {
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 0,
          snapshotRef: "not-a-valid-token",
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);

    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValueOnce(null);
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 0,
          snapshotRef: backlinksSnapshotReference({
            id: "snapshot_1",
            projectId: "project_1",
            fetchedRowCount: 100,
          }),
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);

    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      referringDomains: {
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 1,
        hasMore: true,
        nextOffset: 200,
        rows: [baseDomain],
        totalCount: 300,
      },
    });
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 100,
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });

  it("fences concurrent referring-domains updates via _rdPending claim", async () => {
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      summary: { _mode: "as_is", _provider: "dataforseo", _rdPending: "in_flight" },
    });
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 0,
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);
    expect(mocks.paidCall).not.toHaveBeenCalled();

    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      summary: { _appendPending: "append_in_flight", _mode: "as_is", _provider: "dataforseo" },
    });
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 0,
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);
  });

  it("increments _rdVersion when finishing an update and clears hasMore past max offset", async () => {
    mocks.paidCall.mockResolvedValueOnce({
      costCents: 2,
      rows: [baseDomain],
      totalCount: 25_000,
    });
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValue({
      ...snapshot,
      referringDomains: {
        fetchedAt: "2026-07-24T12:05:00.000Z",
        fetchedCount: 1,
        hasMore: true,
        nextOffset: 10_000,
        rows: [baseDomain],
        totalCount: 25_000,
      },
      summary: { _mode: "as_is", _provider: "dataforseo", _rdVersion: 1 },
    });

    const out = await loadReferringDomains(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 100,
        offset: 10_000,
        target: "acme-store.com",
        targetScope: "site",
      },
    );
    expect(out).toMatchObject({ hasMore: false, nextOffset: 10_001, ok: true });
    expect(mocks.prisma.backlinkSnapshot.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          summary: { _mode: "as_is", _provider: "dataforseo", _rdVersion: 2 },
        }),
      }),
    );

    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 10_001,
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);

    mocks.paidCall.mockClear();
    mocks.prisma.backlinkSnapshot.findFirst.mockResolvedValueOnce(null);
    await expect(
      loadReferringDomains(
        { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
        {
          includeSubdomains: true,
          limit: 100,
          offset: 0,
          target: "acme-store.com",
          targetScope: "site",
        },
      ),
    ).rejects.toBeInstanceOf(BacklinksSnapshotExpiredError);
    expect(mocks.paidCall).not.toHaveBeenCalled();
  });
});
