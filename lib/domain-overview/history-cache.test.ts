import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  cache: new Map<string, { value: unknown; storedAt: Date; expiresAt: Date }>(),
  upsert: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/redis/redis", () => ({
  redisConfigured: () => false,
  getRedisClient: async () => null,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    providerLookupCache: {
      findUnique: async ({ where: { key: lookupKey } }: { where: { key: string } }) =>
        mocks.cache.get(lookupKey) ?? null,
      upsert: async (args: {
        where: { key: string };
        create: { value: unknown; storedAt: Date; expiresAt: Date };
      }) => {
        mocks.upsert(args);
        mocks.cache.set(args.where.key, {
          value: args.create.value,
          storedAt: args.create.storedAt,
          expiresAt: args.create.expiresAt,
        });
        return args.create;
      },
    },
  },
}));
vi.mock("./context", () => ({
  requireDomainOverviewSource: async () => ({
    project: { id: "projectA", lookupCacheTtlSeconds: 3600 },
    source: { provider: { id: "dataforseo" } },
  }),
}));
vi.mock("./snapshot", () => ({
  findDomainOverviewSnapshot: async () => ({}),
  findDomainOverviewSnapshotMetadata: vi.fn(),
  persistDomainOverviewHistory: vi.fn(),
  persistDomainOverviewModules: vi.fn(),
  resolveDomainOverviewSnapshot: vi.fn(),
}));
vi.mock("./provider-call", () => ({
  assertDomainOverviewMaxCost: vi.fn(),
  domainOverviewCostReservation: vi.fn(),
  domainOverviewEstimate: () => ({ history: 1 }),
  fetchDomainHistory: mocks.fetch,
  fetchDomainKeywords: vi.fn(),
  fetchDomainPages: vi.fn(),
  preflightDomainOverview: vi.fn(),
}));

import { loadDomainOverviewHistory } from "./service";

const key = "do:v1:projectA:dataforseo:history:example.com:root:2840:en";
const load = () =>
  loadDomainOverviewHistory(
    { projectId: "projectA", origin: APP_REQUEST_ORIGIN },
    { target: "example.com", locationCode: 2840, languageCode: "en" },
  );
beforeEach(() => {
  mocks.cache.clear();
  vi.clearAllMocks();
  mocks.fetch.mockResolvedValue({ costCents: 1, rows: [] });
});
it("loads history once and stamps fresh raw module values without an envelope", async () => {
  expect(await load()).toMatchObject({ ok: true, cached: false });
  const saved = mocks.cache.get(key)?.value ?? null;
  expect(saved).toEqual({ costCents: 1, data: [], fetchedAt: expect.any(String) });
  expect(await load()).toMatchObject({ ok: true, cached: true, data: [], costCents: 0 });
  expect(mocks.fetch).toHaveBeenCalledOnce();
});
it("reuses legacy timestamp-less history without another paid call or rewriting its expiry", async () => {
  const value = { costCents: 1, data: [] };
  mocks.cache.set(key, {
    value,
    storedAt: new Date(),
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  expect(await load()).toEqual({ ok: true, cached: true, data: [], costCents: 0, fetchedAt: null });
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.cache.get(key)?.value).toBe(value);
});
