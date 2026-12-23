import "server-only";
import {
  acquireProviderLookupLock,
  type ProviderLookupLock,
  providerLookupContentionResetAt,
  waitForProviderLookupCache,
} from "@/lib/provider-lookups/cache";
import { redisConfigured } from "@/lib/redis/redis";
import { releaseAll } from "./metrics-cache";
import type { WeakSpotKeyword, WeakSpotsPlan } from "./weak-spots-plan";
import type { SerpScope } from "./weak-spots-store";

/** Longer than the longest server action, so a lock cannot expire under a running check. */
const LOCK_TTL_SECONDS = 330;

type LockedPlan =
  | { locks: Map<string, ProviderLookupLock>; plan: WeakSpotsPlan; status: "ready" }
  | { resetAt: number; status: "contended" };

/**
 * Locks every keyword that needs a paid request, then plans again under the locks, so two equal
 * requests cannot both pay. A keyword held by another run is waited for, not bought twice.
 */
export async function lockWeakSpots(input: {
  scope: SerpScope;
  plan: () => Promise<WeakSpotsPlan>;
  projectId: string;
}): Promise<LockedPlan> {
  const locks = new Map<string, ProviderLookupLock>();
  const lockKey = (item: WeakSpotKeyword) =>
    `ws:v1:${input.projectId}:${input.scope.countryCode}:${input.scope.languageCode}:${item.normalized}`;
  let plan = await input.plan();
  if (!redisConfigured()) return { locks, plan, status: "ready" };
  try {
    for (;;) {
      const item = paidKeywords(plan).find((candidate) => !locks.has(candidate.normalized));
      if (!item) return { locks, plan, status: "ready" };
      const lock = await acquireProviderLookupLock(lockKey(item), LOCK_TTL_SECONDS);
      if (lock === undefined) {
        // The lock store failed. Reads still work, so the check runs without coordination.
        await releaseAll(locks);
        locks.clear();
        return { locks, plan: await input.plan(), status: "ready" };
      }
      if (lock) {
        locks.set(item.normalized, lock);
        if (paidKeywords(plan).every((candidate) => locks.has(candidate.normalized)))
          plan = await input.plan();
        continue;
      }
      const settled = await waitForProviderLookupCache(lockKey(item), async () => {
        const next = await input.plan();
        return paidKeywords(next).some((other) => other.normalized === item.normalized)
          ? null
          : next;
      });
      if (!settled) {
        const resetAt = await providerLookupContentionResetAt(lockKey(item));
        await releaseAll(locks);
        return { resetAt, status: "contended" };
      }
      plan = settled;
    }
  } catch (error) {
    await releaseAll(locks);
    throw error;
  }
}

/** One order for every run, so two overlapping runs cannot wait for each other. */
function paidKeywords(plan: WeakSpotsPlan) {
  return [...plan.serp, ...plan.ranksOnly].sort((left, right) =>
    left.normalized < right.normalized ? -1 : 1,
  );
}
