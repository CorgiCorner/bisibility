import "server-only";
import type { PaidCallPayment } from "@/lib/action-payment/paid-call";
import { ActionPaymentError } from "@/lib/action-payment/token";
import { keywordWeakSpotRates } from "@/lib/cost-estimate/provider-rates";
import type { ProviderRateContext } from "@/lib/provider-rates/connection-context";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderCallError } from "@/lib/providers/call-error";
import { isProviderAdmissionRefusal, ProviderUsagePersistenceError } from "@/lib/providers/usage";
import type { SerpRankLocation } from "@/lib/serp/location";
import { ProviderLookupSignal, paidProviderCall } from "./paid-call";
import type { ResearchSelection } from "./source-call";
import type { WeakSpotKeyword } from "./weak-spots-plan";
import type { DomainRanks } from "./weak-spots-ranks";
import type { StoredSerpCheck } from "./weak-spots-store";

export const SERP_CONCURRENCY = 10;

type CallContext = {
  maxCostCents?: number;
  origin: ProviderRequestOrigin;
  payment?: PaidCallPayment;
  projectId: string;
  rateContext: ProviderRateContext;
  selected: ResearchSelection;
};

const STOPPING_CODES = new Set([
  "provider_account_restricted",
  "provider_auth",
  "provider_billing",
  "provider_capacity_unavailable",
]);

/** The next request would fail the same way, or its charge could not be recorded. */
function stopsRun(error: unknown) {
  return (
    error instanceof ActionPaymentError ||
    error instanceof ProviderAuthError ||
    error instanceof ProviderUsagePersistenceError ||
    isProviderAdmissionRefusal(error) ||
    (error instanceof ProviderCallError && STOPPING_CODES.has(error.code))
  );
}

/** The error may know the whole call or only its last request, so take the larger amount. */
export function failureCostCents(error: unknown, observedCents: number) {
  const reported =
    error instanceof ProviderLookupSignal
      ? error.outcome.costCents
      : error instanceof ProviderCallError
        ? error.costCents
        : null;
  return Math.max(reported ?? 0, observedCents);
}

async function inParallel<T>(items: readonly T[], run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(SERP_CONCURRENCY, items.length) }, async () => {
      while (next < items.length) await run(items[next++]);
    }),
  );
}

export type SerpRun = {
  checks: Map<string, StoredSerpCheck>;
  costCents: number;
  /** Set when the call ended early. The checks above were still paid for and kept. */
  error: unknown;
};

/**
 * One paid call with one request per keyword. Each request is journaled and priced on its own.
 * `onChecked` runs as soon as a page arrives, so a later failure cannot lose a paid page.
 */
export async function fetchSerpChecks(
  input: CallContext & {
    deadlineAtMs: number;
    /** No new page is requested after this time, so a started one can still finish. */
    startBeforeMs: number;
    keywords: readonly WeakSpotKeyword[];
    location: SerpRankLocation;
    onChecked: (item: WeakSpotKeyword, check: StoredSerpCheck) => Promise<void>;
  },
): Promise<SerpRun> {
  const { provider } = input.selected;
  const checks = new Map<string, StoredSerpCheck>();
  let observedCents = 0;
  let firstError: unknown;
  let stop: { error: unknown } | undefined;
  try {
    const result = await paidProviderCall({
      call: async (credentials, usage) => {
        await inParallel(input.keywords, async (item) => {
          if (stop || Date.now() >= input.startBeforeMs) return;
          try {
            const page = await provider.fetchOrganicTop?.(credentials, {
              attribution: usage,
              deadlineAtMs: input.deadlineAtMs,
              keyword: item.keyword,
              location: input.location,
              tag: usage?.tag,
            });
            if (!page) return;
            observedCents += page.costCents;
            const check = {
              checkedAt: new Date(),
              results: page.rows.map((row) => ({ ...row, domainRank: null, rankChecked: false })),
            };
            checks.set(item.normalized, check);
            await input.onChecked(item, check);
          } catch (error) {
            firstError ??= error;
            if (stopsRun(error)) stop ??= { error };
          }
        });
        // The paid call classifies a stopping error, for example to ask for a reconnection.
        if (stop) throw stop.error;
        if (!checks.size) throw firstError ?? new Error("No keyword was checked in time.");
        return { costCents: observedCents };
      },
      connection: input.selected.connection,
      credential: input.origin.credential,
      feature: "keyword_research",
      itemCount: input.keywords.length,
      maxCostCents: input.maxCostCents,
      payment: input.payment,
      projectId: input.projectId,
      provider,
      rate: keywordWeakSpotRates(provider.id).serp,
      rateContext: input.rateContext,
      requests: input.keywords.length,
      source: input.origin.source,
      trigger: "manual",
    });
    return { checks, costCents: result.costCents, error: undefined };
  } catch (error) {
    if (!checks.size) throw error;
    return { checks, costCents: failureCostCents(error, observedCents), error };
  }
}

/** One paid rank request. A target missing from the answer is stored as answered, unknown. */
export async function fetchDomainRanks(
  input: CallContext & { targets: readonly string[] },
): Promise<{ costCents: number; ranks: DomainRanks }> {
  const { provider } = input.selected;
  const ranks: DomainRanks = new Map();
  let observedCents = 0;
  try {
    const result = await paidProviderCall({
      call: async (credentials, usage) => {
        const page = await provider.fetchDomainRanks?.(credentials, {
          tag: usage?.tag,
          targets: input.targets,
        });
        if (!page) throw new Error("Domain ranks are not available from this provider.");
        observedCents = page.costCents;
        for (const target of input.targets) ranks.set(target, page.ranks.get(target) ?? null);
        return { costCents: page.costCents };
      },
      connection: input.selected.connection,
      credential: input.origin.credential,
      feature: "keyword_research",
      itemCount: input.targets.length,
      maxCostCents: input.maxCostCents,
      payment: input.payment,
      projectId: input.projectId,
      provider,
      rate: keywordWeakSpotRates(provider.id).ranks,
      rateContext: input.rateContext,
      source: input.origin.source,
      trigger: "manual",
    });
    return { costCents: result.costCents, ranks };
  } catch (error) {
    // The answer arrived before accounting failed, so it was paid for and must be kept.
    if (!ranks.size) throw error;
    return { costCents: failureCostCents(error, observedCents), ranks };
  }
}
