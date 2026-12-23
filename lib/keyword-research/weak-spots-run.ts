import "server-only";
import type { PaidCallPayment } from "@/lib/action-payment/paid-call";
import type { ProviderRateContext } from "@/lib/provider-rates/connection-context";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import type { SerpRankLocation } from "@/lib/serp/location";
import type { ResearchSelection } from "./source-call";
import {
  failureCostCents,
  fetchDomainRanks,
  fetchSerpChecks,
  type SerpRun,
} from "./weak-spots-fetch";
import {
  RANK_PAYMENT_KEYS,
  RANK_TARGETS_PER_REQUEST,
  SERP_PAYMENT_KEY,
  type WeakSpotsPlan,
} from "./weak-spots-plan";
import {
  applyDomainRanks,
  type DomainRanks,
  missingRankTargets,
  readDomainRanks,
  writeDomainRanks,
} from "./weak-spots-ranks";
import { type SerpScope, type StoredSerpCheck, writeSerpCheck } from "./weak-spots-store";

/** The page allows 300 seconds. New pages stop early so started ones and the ranks can finish. */
const SERP_START_WINDOW_MS = 150_000;
const SERP_DEADLINE_MS = 210_000;

type RunInput = {
  limit: (spentCents: number) => number | undefined;
  location: SerpRankLocation;
  scope: SerpScope;
  origin: ProviderRequestOrigin;
  payment: (key: string) => PaidCallPayment | undefined;
  plan: WeakSpotsPlan;
  projectId: string;
  rateContext: ProviderRateContext;
  selected: ResearchSelection;
  startedAtMs: number;
  stored: ReadonlyMap<string, StoredSerpCheck>;
};

export type WeakSpotsRun = {
  /** Keywords this run paid for or completed. Everything else is unchanged in storage. */
  checks: Map<string, StoredSerpCheck>;
  costCents: number;
  /** Why no more pages were requested. */
  pageError?: unknown;
  /** Why some ranks could not be read. */
  rankError?: unknown;
};

async function store(input: RunInput, normalizedKeyword: string, check: StoredSerpCheck) {
  try {
    await writeSerpCheck({
      check,
      scope: input.scope,
      normalizedKeyword,
      projectId: input.projectId,
      provider: input.selected.provider.id,
    });
  } catch (error) {
    // The person still gets the paid result, and one failed write must not stop the others.
    console.error("[weak-spots] Failed to store a result page.", error);
  }
}

async function requestSerps(input: RunInput): Promise<SerpRun> {
  if (!input.plan.serp.length) return { checks: new Map(), costCents: 0, error: undefined };
  return fetchSerpChecks({
    deadlineAtMs: input.startedAtMs + SERP_DEADLINE_MS,
    keywords: input.plan.serp,
    location: input.location,
    maxCostCents: input.limit(0),
    onChecked: (item, check) => store(input, item.normalized, check),
    origin: input.origin,
    payment: input.payment(SERP_PAYMENT_KEY),
    projectId: input.projectId,
    rateContext: input.rateContext,
    selected: input.selected,
    startBeforeMs: input.startedAtMs + SERP_START_WINDOW_MS,
  });
}

/** Answers from the cache first, then as few requests as the remaining sites need. */
async function requestRanks(
  input: RunInput,
  checks: Iterable<StoredSerpCheck>,
  options: { cacheOnly: boolean; spentCents: number },
): Promise<{ costCents: number; error: unknown; ranks: DomainRanks }> {
  const owner = { connectionId: input.selected.connection.id, projectId: input.projectId };
  const targets = missingRankTargets(checks);
  const ranks = await readDomainRanks(owner, targets);
  const unknown = targets.filter((target) => !ranks.has(target));
  let costCents = 0;
  if (options.cacheOnly) return { costCents, error: undefined, ranks };
  for (const [index, key] of RANK_PAYMENT_KEYS.entries()) {
    const start = index * RANK_TARGETS_PER_REQUEST;
    const batch = unknown.slice(start, start + RANK_TARGETS_PER_REQUEST);
    if (!batch.length) break;
    try {
      const answer = await fetchDomainRanks({
        maxCostCents: input.limit(options.spentCents + costCents),
        origin: input.origin,
        payment: input.payment(key),
        projectId: input.projectId,
        rateContext: input.rateContext,
        selected: input.selected,
        targets: batch,
      });
      costCents += answer.costCents;
      for (const [target, rank] of answer.ranks) ranks.set(target, rank);
      await writeDomainRanks(owner, answer.ranks);
    } catch (error) {
      console.error("[weak-spots] Domain ranks are not available.", error);
      return { costCents: costCents + failureCostCents(error, 0), error, ranks };
    }
  }
  return { costCents, error: undefined, ranks };
}

export async function runWeakSpots(input: RunInput): Promise<WeakSpotsRun> {
  const serp = await requestSerps(input);
  const checks = new Map(serp.checks);
  const candidates = new Map(serp.checks);
  for (const { normalized } of input.plan.ranksOnly) {
    const check = input.stored.get(normalized);
    if (check) candidates.set(normalized, check);
  }
  if (!candidates.size) return { checks, costCents: serp.costCents, pageError: serp.error };
  const answer = await requestRanks(input, candidates.values(), {
    // The page requests ended on an error that the next paid request would meet again.
    cacheOnly: serp.error !== undefined,
    spentCents: serp.costCents,
  });
  // Nothing was bought and nothing was answered, so this is a failed run, not a partial one.
  if (answer.error !== undefined && !serp.checks.size && !answer.ranks.size) throw answer.error;
  if (answer.ranks.size)
    await Promise.all(
      [...candidates].map(async ([normalized, check]) => {
        const ranked = applyDomainRanks(check, answer.ranks);
        if (!ranked.results.some((result, index) => result !== check.results[index])) return;
        checks.set(normalized, ranked);
        await store(input, normalized, ranked);
      }),
    );
  return {
    checks,
    costCents: serp.costCents + answer.costCents,
    pageError: serp.error,
    rankError: answer.error,
  };
}
