import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readProviderLookupCache, withProviderLookupCache } from "./cache";

const mocks = vi.hoisted(() => ({
  getRedisClient: vi.fn(),
  redisConfigured: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/redis/redis", () => ({
  getRedisClient: mocks.getRedisClient,
  redisConfigured: mocks.redisConfigured,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    providerLookupCache: {
      findUnique: mocks.findUnique,
      upsert: mocks.upsert,
      deleteMany: mocks.deleteMany,
    },
  },
}));

const futureDate = (seconds = 3600) => new Date(Date.now() + seconds * 1000);

describe("provider lookup cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redisConfigured.mockReturnValue(true);
    mocks.findUnique.mockResolvedValue(null);
    mocks.upsert.mockResolvedValue({});
    mocks.deleteMany.mockResolvedValue({ count: 0 });
  });

  afterEach(() => vi.useRealTimers());

  it("returns Postgres cache hits without loading or touching Redis", async () => {
    const load = vi.fn();
    mocks.redisConfigured.mockReturnValue(false);
    mocks.findUnique.mockResolvedValue({
      value: { rows: [] },
      storedAt: new Date(),
      expiresAt: futureDate(),
    });
    await expect(withProviderLookupCache({ key: "key", load, ttlSeconds: 60 })).resolves.toEqual({
      cached: true,
      status: "success",
      value: { rows: [] },
    });
    expect(load).not.toHaveBeenCalled();
    expect(mocks.getRedisClient).not.toHaveBeenCalled();
  });

  it("rechecks Postgres after acquiring a Redis lock and avoids duplicate spend", async () => {
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      value: { rows: ["writer"] },
      storedAt: new Date(),
      expiresAt: futureDate(),
    });
    const load = vi.fn();
    mocks.getRedisClient.mockResolvedValue({
      eval: vi.fn().mockResolvedValue(1),
      set: vi.fn().mockResolvedValue("OK"),
    });
    await expect(withProviderLookupCache({ key: "key", load, ttlSeconds: 60 })).resolves.toEqual({
      cached: true,
      status: "success",
      value: { rows: ["writer"] },
    });
    expect(load).not.toHaveBeenCalled();
  });

  it("polls Postgres during a contended lock and returns a concurrent empty result", async () => {
    vi.useFakeTimers();
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      value: { rows: [] },
      storedAt: new Date(),
      expiresAt: futureDate(),
    });
    mocks.getRedisClient.mockResolvedValue({ set: vi.fn().mockResolvedValue(null) });
    const pending = withProviderLookupCache({ key: "key", load: vi.fn(), ttlSeconds: 60 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(pending).resolves.toMatchObject({ cached: true, value: { rows: [] } });
  });

  it("fresh skips reads, loads, and upserts the result to Postgres", async () => {
    const set = vi.fn().mockResolvedValueOnce("OK");
    mocks.getRedisClient.mockResolvedValue({ eval: vi.fn(), set });
    await expect(
      withProviderLookupCache({
        fresh: true,
        key: "key",
        load: async () => ({ rows: [] }),
        ttlSeconds: 60,
      }),
    ).resolves.toMatchObject({ cached: false, value: { rows: [] } });
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: "key" },
        create: expect.objectContaining({ key: "key", value: { rows: [] } }),
      }),
    );
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith("key:lock", expect.any(String), { EX: 60, NX: true });
  });

  it("supports persist: false with a custom read helper for durable snapshot models", async () => {
    const read = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const set = vi.fn().mockResolvedValueOnce("OK");
    mocks.getRedisClient.mockResolvedValue({ eval: vi.fn(), set });
    await expect(
      withProviderLookupCache({
        key: "bl:v3:p:c:example.com:site:1:as_is:100",
        load: async () => ({ ok: true }),
        persist: false,
        read,
        ttlSeconds: 60,
      }),
    ).resolves.toEqual({ cached: false, status: "success", value: { ok: true } });
    expect(read).toHaveBeenCalledTimes(2);
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("reads and writes Postgres even when Redis is disabled or unreachable", async () => {
    const load = vi.fn().mockResolvedValue({ rows: ["provider"] });
    mocks.redisConfigured.mockReturnValue(false);
    await expect(
      withProviderLookupCache({ key: "key", load, ttlSeconds: 60 }),
    ).resolves.toMatchObject({ cached: false, value: { rows: ["provider"] } });
    expect(mocks.upsert).toHaveBeenCalledTimes(1);

    mocks.redisConfigured.mockReturnValue(true);
    mocks.getRedisClient.mockRejectedValue(new Error("offline"));
    await expect(
      withProviderLookupCache({ key: "key", load, ttlSeconds: 60 }),
    ).resolves.toMatchObject({ cached: false, value: { rows: ["provider"] } });
    expect(load).toHaveBeenCalledTimes(2);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
  });

  it("passes through safely when Postgres fails", async () => {
    const load = vi.fn().mockResolvedValue({ rows: ["provider"] });
    mocks.findUnique.mockRejectedValueOnce(new Error("db offline"));
    await expect(
      withProviderLookupCache({ key: "key", load, ttlSeconds: 60 }),
    ).resolves.toMatchObject({ cached: false, value: { rows: ["provider"] } });
    expect(load).toHaveBeenCalledTimes(1);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("returns the remaining lock TTL after a realistic contention wait", async () => {
    vi.useFakeTimers();
    mocks.findUnique.mockResolvedValue(null);
    mocks.getRedisClient.mockResolvedValue({
      pTTL: vi.fn().mockResolvedValue(42_000),
      set: vi.fn().mockResolvedValue(null),
    });
    const pending = withProviderLookupCache({ key: "key", load: vi.fn(), ttlSeconds: 60 });
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(pending).resolves.toMatchObject({
      resetAt: Date.now() + 42_000,
      status: "contended",
    });
    expect(mocks.findUnique).toHaveBeenCalledTimes(9);
  });
});

it.each([
  ["kr:v2:p:c:seed:Poland:pl:related:100:0", { fetchedAt: new Date().toISOString(), rows: [] }],
  ["km:v1:p:c:PL:0:hash", { fetchedAt: new Date().toISOString(), rows: [] }],
  ["rk:v2:p:c:example.com:PL:100:0", { fetchedAt: new Date().toISOString(), rows: [] }],
  ["bl:v3:p:c:example.com:site:1:as_is:100", { fetchedAt: new Date().toISOString(), rows: [] }],
  ["do:v1:p:c:history:example.com:root:2840:en", { costCents: 1, data: [] }],
  ["do:v1:p:c:keywords:example.com:root:2840:en:100:0", { costCents: 1, data: { rows: [] } }],
  ["do:v1:p:c:pages:example.com:root:2840:en:100:0", { costCents: 1, data: { rows: [] } }],
  ["do:v1:p:c:overview:example.com:root:2840:en", { costCents: 1, data: {} }],
  ["ai:v2:p:c:ai_visibility:hash", { reportId: "agr_test", result: { rows: [] } }],
])("preserves raw result hits and Postgres expiry for %s", async (key, value) => {
  const { withProjectCachePolicy } = await import("./project-cache-policy");
  mocks.findUnique.mockResolvedValue({
    value,
    storedAt: new Date(),
    expiresAt: futureDate(3600),
  });
  expect(await readProviderLookupCache(key)).toEqual(value);
  await withProjectCachePolicy(3600, async () => {
    const load = vi.fn();
    expect(await withProviderLookupCache({ key, load, ttlSeconds: 3600 })).toMatchObject({
      cached: true,
      value,
    });
    expect(load).not.toHaveBeenCalled();
  });
  mocks.findUnique.mockResolvedValue(null);
  expect(await readProviderLookupCache(key)).toBeNull();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("limits timestamp-less project entries using Postgres storedAt when policy is shortened", async () => {
  const { withProjectCachePolicy } = await import("./project-cache-policy");
  const key = "do:v1:p:c:history:example.com:root:2840:en";
  mocks.findUnique.mockResolvedValue({
    value: { costCents: 1, data: [] },
    storedAt: new Date(Date.now() - 7200 * 1000),
    expiresAt: futureDate(36000),
  });
  expect(await withProjectCachePolicy(3600, () => readProviderLookupCache(key))).toBeNull();
  expect(await withProjectCachePolicy(43200, () => readProviderLookupCache(key))).toEqual({
    costCents: 1,
    data: [],
  });
});

it("rejects shared Prompt Research evidence outside the current project's reuse window", async () => {
  const { withProjectCachePolicy } = await import("./project-cache-policy");
  const key = `ai:prompt-research-v2:${"c".repeat(64)}`;
  const value = { result: { fetchedAt: new Date(Date.now() - 7200000).toISOString(), rows: [] } };
  mocks.findUnique.mockResolvedValue({
    value,
    storedAt: new Date(Date.now() - 7200000),
    expiresAt: futureDate(86400),
  });
  expect(await withProjectCachePolicy(3600, () => readProviderLookupCache(key))).toBeNull();
  expect(await withProjectCachePolicy(null, () => readProviderLookupCache(key))).toEqual(value);
});
