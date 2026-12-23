import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { lookupCacheScope } from "@/lib/project-data-cache/key";
import {
  cachedValueTime,
  projectCacheEntryCurrent,
} from "@/lib/provider-lookups/project-cache-policy";
import { getRedisClient, redisConfigured } from "@/lib/redis/redis";

const LOCK_TTL_SECONDS = 60;
const POLL_DELAYS_MS = [500, 750, 1_000, 1_250, 1_500, 1_500, 1_750, 1_750];
const REDIS_OPERATION_TIMEOUT_MS = 1_000;

export type ProviderLookupLock = { key: string; token: string };

export function providerLookupCacheConfigured() {
  return true;
}

async function withTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Provider lookup cache operation timed out.")),
          REDIS_OPERATION_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function redisOperation<T>(
  operation: (redis: NonNullable<Awaited<ReturnType<typeof getRedisClient>>>) => Promise<T>,
) {
  try {
    const redis = await withTimeout(getRedisClient());
    if (!redis) return undefined;
    return await withTimeout(operation(redis));
  } catch {
    return undefined;
  }
}

export function positiveTtl(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export async function readProviderLookupCache<T>(key: string): Promise<T | null | undefined> {
  try {
    const row = await prisma.providerLookupCache.findUnique({
      where: { key },
      select: { value: true, storedAt: true, expiresAt: true },
    });
    const now = Date.now();
    if (!row || row.expiresAt.getTime() <= now) return null;
    return projectCacheEntryCurrent(key, row.value, now, row.storedAt.getTime())
      ? (row.value as T)
      : null;
  } catch {
    return undefined;
  }
}

export async function acquireProviderLookupLock(
  key: string,
  ttlSeconds = LOCK_TTL_SECONDS,
): Promise<ProviderLookupLock | null | undefined> {
  if (!redisConfigured()) return null;
  const token = randomUUID();
  const lockKey = `${key}:lock`;
  const acquired = await redisOperation((redis) =>
    redis.set(lockKey, token, { EX: ttlSeconds, NX: true }),
  );
  if (acquired === undefined) return undefined;
  return acquired === "OK" ? { key: lockKey, token } : null;
}

export async function releaseProviderLookupLock(lock?: ProviderLookupLock | null) {
  if (!lock) return;
  await redisOperation((redis) =>
    redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      { arguments: [lock.token], keys: [lock.key] },
    ),
  );
}

export async function isProviderLookupLocked(key: string): Promise<boolean | undefined> {
  if (!redisConfigured()) return false;
  const result = await redisOperation((redis) => redis.exists(`${key}:lock`));
  return result === undefined ? undefined : Number(result) > 0;
}

export async function anyProviderLookupLocked(
  keys: readonly string[],
): Promise<boolean | undefined> {
  if (!keys.length || !redisConfigured()) return false;
  const result = await redisOperation((redis) => redis.exists(keys.map((key) => `${key}:lock`)));
  return result === undefined ? undefined : Number(result) > 0;
}

export async function writeProviderLookupCache<T>(key: string, value: T, ttlSeconds: number) {
  if (value === undefined) return false;
  const now = new Date();
  const valueTime = cachedValueTime(value);
  const storedAt = Number.isFinite(valueTime) ? new Date(valueTime) : now;
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const { projectId, module } = lookupCacheScope(key);
  const jsonValue = value === null ? Prisma.JsonNull : (value as Prisma.InputJsonValue);
  try {
    await prisma.providerLookupCache.upsert({
      where: { key },
      create: { key, projectId, module, value: jsonValue, storedAt, expiresAt },
      update: { projectId, module, value: jsonValue, storedAt, expiresAt },
    });
    return true;
  } catch {
    return false;
  }
}

/** One read for many keys. Missing and expired keys are absent; undefined means no store. */
export async function readProviderLookupCacheEntries<T>(
  keys: readonly string[],
): Promise<Map<string, T> | undefined> {
  if (!keys.length) return new Map();
  try {
    const rows = await prisma.providerLookupCache.findMany({
      where: { key: { in: [...keys] } },
      select: { key: true, value: true, storedAt: true, expiresAt: true },
    });
    const now = Date.now();
    return new Map(
      rows
        .filter(
          (row) =>
            row.expiresAt.getTime() > now &&
            projectCacheEntryCurrent(row.key, row.value, now, row.storedAt.getTime()),
        )
        .map((row) => [row.key, row.value as T]),
    );
  } catch {
    return undefined;
  }
}

/** Replaces many entries that share one lifetime in one transaction. */
export async function writeProviderLookupCacheEntries<T>(
  entries: ReadonlyMap<string, T>,
  ttlSeconds: number,
) {
  if (!entries.size) return true;
  const storedAt = new Date();
  const expiresAt = new Date(storedAt.getTime() + ttlSeconds * 1000);
  try {
    await prisma.$transaction([
      prisma.providerLookupCache.deleteMany({ where: { key: { in: [...entries.keys()] } } }),
      prisma.providerLookupCache.createMany({
        data: [...entries].map(([key, value]) => ({
          key,
          ...lookupCacheScope(key),
          value: value as Prisma.InputJsonValue,
          storedAt,
          expiresAt,
        })),
        skipDuplicates: true,
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForProviderLookupCache<T>(
  key: string,
  read?: () => Promise<T | null | undefined>,
) {
  const readEntry = read ?? (() => readProviderLookupCache<T>(key));
  for (const delay of POLL_DELAYS_MS) {
    await wait(delay);
    const cached = await readEntry();
    if (cached === undefined) return undefined;
    if (cached) return cached;
  }
  return null;
}

export async function providerLookupContentionResetAt(key: string) {
  const remaining = await redisOperation((redis) => redis.pTTL(`${key}:lock`));
  return Date.now() + (typeof remaining === "number" && remaining > 0 ? remaining : 5_000);
}

export type ProviderLookupCacheResult<T> =
  { cached: boolean; status: "success"; value: T } | { resetAt: number; status: "contended" };

export async function withProviderLookupCache<T>(input: {
  fresh?: boolean;
  key: string;
  load: () => Promise<T>;
  persist?: boolean;
  read?: () => Promise<T | null | undefined>;
  ttlSeconds: number;
  lockTtlSeconds?: number;
}): Promise<ProviderLookupCacheResult<T>> {
  let storeAvailable = true;
  const readEntry = input.read ?? (() => readProviderLookupCache<T>(input.key));
  if (!input.fresh) {
    const cached = await readEntry();
    if (cached === undefined) storeAvailable = false;
    else if (cached) return { cached: true, status: "success", value: cached };
  }
  const locksEnabled = storeAvailable && redisConfigured();
  const lock = locksEnabled
    ? await acquireProviderLookupLock(input.key, input.lockTtlSeconds)
    : undefined;
  if (locksEnabled && lock === null) {
    const cached = await waitForProviderLookupCache<T>(input.key, readEntry);
    if (cached === undefined) storeAvailable = false;
    else if (!input.fresh && cached) return { cached: true, status: "success", value: cached };
    else return { resetAt: await providerLookupContentionResetAt(input.key), status: "contended" };
  }
  if (lock && !input.fresh) {
    const cached = await readEntry();
    if (cached) {
      await releaseProviderLookupLock(lock);
      return { cached: true, status: "success", value: cached };
    }
  }
  try {
    const value = await input.load();
    if (storeAvailable && input.persist !== false) {
      await writeProviderLookupCache(input.key, value, input.ttlSeconds).catch(() => false);
    }
    return { cached: false, status: "success", value };
  } finally {
    await Promise.resolve(releaseProviderLookupLock(lock)).catch(() => undefined);
  }
}

export async function deleteProviderLookupCache(key: string) {
  try {
    await prisma.providerLookupCache.deleteMany({ where: { key } });
  } catch {
    // Ignore transient cache cleanup failures.
  }
}
