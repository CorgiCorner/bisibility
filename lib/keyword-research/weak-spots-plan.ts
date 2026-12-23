import "server-only";
import { type ActionPaymentInput, prepareActionPayment } from "@/lib/action-payment/session";
import { keywordWeakSpotRates } from "@/lib/cost-estimate/provider-rates";
import { requiredConnectionEstimate } from "@/lib/provider-lookups/connection-estimate";
import type { ProviderRateContext } from "@/lib/provider-rates/connection-context";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import type { KeywordResearchProject } from "./context";
import type { ResearchSelection } from "./source-call";
import { WEAK_SPOT_RESULT_COUNT } from "./weak-spots";
import { missingRankTargets, readDomainRanks } from "./weak-spots-ranks";
import {
  type SerpScope,
  type StoredSerpCheck,
  serpCheckFresh,
  WEAK_SPOT_REUSE_MS,
} from "./weak-spots-store";

export const SERP_PAYMENT_KEY = "serp";
export const RANK_PAYMENT_KEYS = ["domain-ranks", "domain-ranks-2"] as const;
/** The provider accepts at most this many targets in one rank request. */
export const RANK_TARGETS_PER_REQUEST = 1000;
/** Every result host, plus its registrable domain when the host is a subdomain. */
const MAX_RANK_TARGETS_PER_KEYWORD = WEAK_SPOT_RESULT_COUNT * 2;

export type WeakSpotKeyword = { keyword: string; normalized: string };

export type WeakSpotsPlan = {
  /** Everything these keywords need is stored, so they cost nothing. */
  complete: WeakSpotKeyword[];
  /** Positions are fresh, but some ranks were never answered. */
  ranksOnly: WeakSpotKeyword[];
  /** The most targets the rank requests of this run can hold. */
  rankTargetLimit: number;
  serp: WeakSpotKeyword[];
  /** The provider cannot check these, so they are never priced or requested. */
  unsupported: WeakSpotKeyword[];
};

export async function planWeakSpots(input: {
  connectionId: string;
  fresh?: boolean;
  keywords: WeakSpotKeyword[];
  projectId: string;
  stored: ReadonlyMap<string, StoredSerpCheck>;
  supports: (keyword: string) => boolean;
}): Promise<WeakSpotsPlan> {
  const plan: WeakSpotsPlan = {
    complete: [],
    ranksOnly: [],
    rankTargetLimit: 0,
    serp: [],
    unsupported: [],
  };
  const incomplete: StoredSerpCheck[] = [];
  for (const item of input.keywords) {
    if (!input.supports(item.keyword)) {
      plan.unsupported.push(item);
      continue;
    }
    const check = input.fresh ? undefined : input.stored.get(item.normalized);
    if (!check || !serpCheckFresh(check)) plan.serp.push(item);
    else if (missingRankTargets([check]).length) {
      plan.ranksOnly.push(item);
      incomplete.push(check);
    } else plan.complete.push(item);
  }
  const targets = missingRankTargets(incomplete);
  const cached = await readDomainRanks(input, targets);
  plan.rankTargetLimit =
    targets.filter((target) => !cached.has(target)).length +
    plan.serp.length * MAX_RANK_TARGETS_PER_KEYWORD;
  return plan;
}

export type WeakSpotsEstimateCents = { ranks: number[]; serp: number; total: number };

/** The most this run can cost. Fewer distinct sites and cached ranks only make it cheaper. */
export async function estimateWeakSpots(
  selected: ResearchSelection,
  context: ProviderRateContext,
  plan: WeakSpotsPlan,
): Promise<WeakSpotsEstimateCents> {
  const rates = keywordWeakSpotRates(selected.provider.id);
  const estimate = (rate: (typeof rates)["serp"], itemCount: number) =>
    itemCount
      ? requiredConnectionEstimate({
          connection: selected.connection,
          context,
          feature: "keyword_research",
          itemCount,
          providerId: selected.provider.id,
          rate,
        })
      : 0;
  const serp = await estimate(rates.serp, plan.serp.length);
  const ranks = await Promise.all(
    rankRequestSizes(plan.rankTargetLimit).map((size) => estimate(rates.ranks, size)),
  );
  return { ranks, serp, total: roundCents(ranks.reduce((sum, cents) => sum + cents, serp)) };
}

/** One size per payment child. Zero means that child has nothing to request. */
function rankRequestSizes(targets: number) {
  return RANK_PAYMENT_KEYS.map((_, index) =>
    Math.max(0, Math.min(RANK_TARGETS_PER_REQUEST, targets - index * RANK_TARGETS_PER_REQUEST)),
  );
}

export function roundCents(value: number) {
  return Number(value.toFixed(6));
}

export function prepareWeakSpotsPayment(
  input: ActionPaymentInput & {
    actorId?: string | null;
    fresh?: boolean;
    maxCostCents?: number;
    origin: ProviderRequestOrigin;
  },
  project: KeywordResearchProject,
  selected: ResearchSelection,
  request: {
    estimate: WeakSpotsEstimateCents;
    keywords: WeakSpotKeyword[];
    scope: SerpScope;
    plan: WeakSpotsPlan;
  },
) {
  const { estimate, plan } = request;
  const order = request.keywords.map((item) => item.normalized).sort();
  // A keyword that another run stored meanwhile may drop out of an accepted quote, never join it.
  const items = (keywords: WeakSpotKeyword[]) =>
    keywords.map((item) => String(order.indexOf(item.normalized))).sort();
  const sizes = rankRequestSizes(plan.rankTargetLimit);
  return prepareActionPayment({
    acceptedPayment: input.acceptedPayment,
    actorId: input.actorId,
    children: [
      {
        cached: plan.serp.length === 0,
        costCents: estimate.serp,
        key: SERP_PAYMENT_KEY,
        payableItems: items(plan.serp),
        quantity: plan.serp.length,
        requests: plan.serp.length || undefined,
      },
      ...RANK_PAYMENT_KEYS.map((key, index) => ({
        cached: sizes[index] === 0,
        costCents: estimate.ranks[index],
        key,
        payableItems: sizes[index] ? items([...plan.serp, ...plan.ranksOnly]) : [],
        quantity: sizes[index],
      })),
    ],
    connection: selected.connection,
    feature: "keyword_research",
    // A run that only adds missing ranks keeps the age of the stored page, so it promises nothing.
    reuseWindowSeconds: plan.serp.length ? WEAK_SPOT_REUSE_MS / 1000 : null,
    maxCostCents: input.maxCostCents,
    ownerId: project.ownerId,
    paymentOptionId: input.paymentOptionId,
    projectId: project.id,
    provider: selected.provider,
    request: [
      "weak-spots",
      order,
      request.scope.countryCode,
      request.scope.languageCode,
      input.fresh ?? false,
    ],
    requirePayment: input.requirePayment,
    source: input.origin.source,
  });
}
