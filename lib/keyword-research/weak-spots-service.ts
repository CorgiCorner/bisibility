import "server-only";
import { paymentAdmissionFailure } from "@/lib/action-payment/admission-failure";
import {
  enumerateActionPaymentOptions,
  selectActionPaymentCandidate,
} from "@/lib/action-payment/options";
import { type ActionPaymentInput, paymentFailure } from "@/lib/action-payment/session";
import { withContextRequestUsage } from "@/lib/analytics/request-usage-context";
import { requireApiPublicId } from "@/lib/api/public-id";
import { withProjectCachePolicy } from "@/lib/provider-lookups/project-cache-policy";
import { loadProviderRateContext } from "@/lib/provider-rates/connection-context";
import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import { remainingRequestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import { ProviderCallError } from "@/lib/providers/call-error";
import { researchScopeForLocation, supportsResearchScope } from "@/lib/serp/research-capability";
import { eligibleResearchConnections, keywordResearchProject, researchLocation } from "./context";
import { releaseAll, uniqueKeywords } from "./metrics-cache";
import { ProviderLookupSignal } from "./paid-call";
import {
  type KeywordWeakSpotsOutcome,
  WEAK_SPOT_MAX_KEYWORDS,
  type WeakSpotsStop,
} from "./weak-spots";
import { lockWeakSpots } from "./weak-spots-locks";
import {
  estimateWeakSpots,
  planWeakSpots,
  prepareWeakSpotsPayment,
  roundCents,
  type WeakSpotKeyword,
  type WeakSpotsPlan,
} from "./weak-spots-plan";
import { runWeakSpots, type WeakSpotsRun } from "./weak-spots-run";
import {
  rankMissing,
  readSerpChecks,
  type StoredSerpCheck,
  serpScope,
  serpStrength,
} from "./weak-spots-store";

export type FindKeywordWeakSpotsInput = ActionPaymentInput & {
  actorId?: string | null;
  connectionId?: string;
  estimateOnly?: boolean;
  /** Buys a new result page even when a recent one is stored. */
  fresh?: boolean;
  keywords: string[];
  locationKey?: string;
  maxCostCents?: number;
  origin: ProviderRequestOrigin;
  projectId: string;
};

type Payment = Awaited<ReturnType<typeof prepareWeakSpotsPayment>>;

/** A failed run keeps the receipt of every request that was already attempted. */
function failedOutcome(error: unknown, payment: Payment): KeywordWeakSpotsOutcome {
  const receipt = payment?.hasAttempted ? { payment: payment.receipt() } : {};
  const refused = paymentFailure(error);
  if (refused) return { ...refused, ...receipt };
  const admission = receipt.payment ? paymentAdmissionFailure(error, receipt.payment) : null;
  if (admission) return admission;
  if (error instanceof ProviderLookupSignal) return { ...error.outcome, ...receipt };
  if (error instanceof ProviderCallError && error.code === "provider_account_restricted")
    throw error;
  if (receipt.payment || error instanceof ProviderCallError)
    return {
      ok: false,
      reason: "provider_error",
      ...(error instanceof ProviderCallError && error.costCents !== null
        ? { costCents: error.costCents }
        : {}),
      ...receipt,
    };
  throw error;
}

const SPENDING_LIMITS = new Set<string>([
  "budget_exhausted",
  "cost_limit_exceeded",
  "insufficient_credits",
  "wallet_budget_exhausted",
]);

function stopReason(error: unknown, payment: Payment): WeakSpotsStop {
  if (error instanceof ProviderCallError && error.code === "provider_account_restricted")
    return { ok: false, reason: "account_restricted" };
  try {
    const failure = failedOutcome(error, payment);
    // The cost and the receipt already belong to the result itself.
    if (!failure.ok) return { ...failure, costCents: undefined, payment: undefined };
  } catch {
    // An unexpected error has no reason to show.
  }
  return { ok: false, reason: "provider_error" };
}

/** A failed rank request is reported as unavailable ranks, unless a spending limit refused it. */
function runStop(run: WeakSpotsRun, payment: Payment): WeakSpotsStop | undefined {
  if (run.pageError !== undefined) return stopReason(run.pageError, payment);
  if (run.rankError === undefined) return undefined;
  const stop = stopReason(run.rankError, payment);
  return SPENDING_LIMITS.has(stop.reason) ? stop : undefined;
}

function successOutcome(input: {
  keywords: WeakSpotKeyword[];
  payment: Payment;
  plan: WeakSpotsPlan;
  projectDomain: string | null;
  provider: string;
  run: WeakSpotsRun;
  stored: ReadonlyMap<string, StoredSerpCheck>;
}): KeywordWeakSpotsOutcome {
  const { plan, run } = input;
  const failed = new Set(
    [...plan.unsupported, ...plan.serp.filter((item) => !run.checks.has(item.normalized))].map(
      (item) => item.normalized,
    ),
  );
  const checks = input.keywords.map((item) =>
    failed.has(item.normalized)
      ? undefined
      : (run.checks.get(item.normalized) ?? input.stored.get(item.normalized)),
  );
  const checkedCount = run.checks.size;
  const stopped = runStop(run, input.payment);
  return {
    cachedCount: input.keywords.length - checkedCount - failed.size,
    checkedCount,
    costCents: roundCents(run.costCents),
    failedCount: failed.size,
    ok: true,
    ...(input.payment ? { payment: input.payment.receipt() } : {}),
    provider: input.provider,
    ...(stopped ? { stopped } : {}),
    ranksUnavailable: checks.some((check) => check?.results.some(rankMissing)),
    rows: input.keywords.map((item, index) => {
      const check = checks[index];
      return {
        keyword: item.keyword,
        serpStrength: check ? serpStrength(check, input.projectDomain) : null,
      };
    }),
  };
}

async function findWeakSpots(input: FindKeywordWeakSpotsInput): Promise<KeywordWeakSpotsOutcome> {
  const startedAtMs = Date.now();
  const keywords = uniqueKeywords(input.keywords);
  if (!keywords.length || keywords.length > WEAK_SPOT_MAX_KEYWORDS)
    throw new RangeError(`Weak spots accept 1 to ${WEAK_SPOT_MAX_KEYWORDS} keywords.`);
  const project = await keywordResearchProject(input.projectId);
  if (!project) return { ok: false, reason: "no_source" };
  return withProjectCachePolicy(project.lookupCacheTtlSeconds, async () => {
    const eligible = eligibleResearchConnections(project, "weak-spots");
    const selected = selectActionPaymentCandidate(
      eligible,
      input.connectionId ? requireApiPublicId(input.connectionId, "conn") : undefined,
      input.paymentOptionId,
      "keyword_research",
    );
    if (!selected) return { ok: false, reason: "no_source" };
    const location = await researchLocation(project, input.locationKey);
    if (!supportsResearchScope(location.value.gl, location.value.hl))
      return { ok: false, reason: "unsupported_location" };
    const scope = serpScope(location.value.gl, location.value.hl);
    const rateContext =
      selected.provider.id === "dataforseo"
        ? LIST_PROVIDER_RATE_CONTEXT
        : await loadProviderRateContext(selected.connection.id, "keyword_research");

    let stored = new Map<string, StoredSerpCheck>();
    const serpLocation = researchScopeForLocation(location.value);
    const supported = new Set(
      keywords
        .filter(
          (item) =>
            selected.provider.supportsOrganicTop?.({ ...item, location: serpLocation }) ?? true,
        )
        .map((item) => item.keyword),
    );
    const makePlan = async () => {
      stored = await readSerpChecks({
        keywords: keywords.map((item) => item.normalized),
        scope,
        projectId: project.id,
      });
      return planWeakSpots({
        connectionId: selected.connection.id,
        fresh: input.fresh,
        keywords,
        projectId: project.id,
        stored,
        supports: (keyword) => supported.has(keyword),
      });
    };
    const quote = async (plan: WeakSpotsPlan) => {
      const estimate = await estimateWeakSpots(selected, rateContext, plan);
      const payment = await prepareWeakSpotsPayment(input, project, selected, {
        estimate,
        keywords,
        scope,
        plan,
      });
      return { estimate, payment };
    };

    if (input.estimateOnly) {
      const plan = await makePlan();
      const { estimate, payment } = await quote(plan);
      return {
        cachedCount: plan.complete.length,
        checkCount: plan.serp.length + plan.ranksOnly.length,
        costCents: estimate.total,
        estimate: true,
        ok: true,
        ...(payment
          ? {
              payment: payment.quote,
              paymentOptions: enumerateActionPaymentOptions(eligible, "keyword_research"),
            }
          : {}),
        provider: selected.provider.label,
      };
    }

    const locked = await lockWeakSpots({ scope, plan: makePlan, projectId: project.id });
    if (locked.status === "contended")
      return { ok: false, reason: "in_progress", resetAt: locked.resetAt };
    const { locks, plan } = locked;
    let payment: Payment = null;
    try {
      const quoted = await quote(plan);
      payment = quoted.payment;
      const estimatedCostCents = quoted.estimate.total;
      if (
        estimatedCostCents > 0 &&
        input.maxCostCents !== undefined &&
        estimatedCostCents > input.maxCostCents
      )
        return { estimatedCostCents, ok: false, reason: "cost_limit_exceeded" };
      const run = await runWeakSpots({
        limit: (spentCents) => remainingRequestCostLimit(input.maxCostCents, spentCents),
        location: serpLocation,
        scope,
        origin: input.origin,
        payment: (key) => payment?.child(key),
        plan,
        projectId: project.id,
        rateContext,
        selected,
        startedAtMs,
        stored,
      });
      return successOutcome({
        keywords,
        payment,
        plan,
        projectDomain: project.domain,
        provider: selected.provider.label,
        run,
        stored,
      });
    } catch (error) {
      return failedOutcome(error, payment);
    } finally {
      await releaseAll(locks);
    }
  });
}

/** Today's top organic results of each keyword, with the authority of every ranking site. */
export const findKeywordWeakSpots = withContextRequestUsage(
  "keyword_research",
  (input: FindKeywordWeakSpotsInput) =>
    findWeakSpots(input).catch((error: unknown) => {
      const refused = paymentFailure(error);
      if (refused) return refused;
      throw error;
    }),
);
