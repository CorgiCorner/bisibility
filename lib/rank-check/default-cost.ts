import {
  type FlatPerCheckCostOptions,
  flatPerCheckCostCents,
  pagesPerCheck,
} from "@/lib/cost-estimate/estimate";
import { rateForProvider } from "@/lib/cost-estimate/provider-rates";
import { type ProviderRateContext, resolveProviderRate } from "@/lib/provider-rates/resolver";
import type { SerpDepth } from "@/lib/serp/constants";

const DEFAULT_FLAT_OPTION_KEY = "live";
const DEFAULT_PLAN_KEY = "production";

export type RankCheckCostEstimateOptions = FlatPerCheckCostOptions & {
  measuredRateBaselineDepth?: SerpDepth;
};

export function defaultCostPerBillingUnitCents(providerId: string | undefined): number {
  if (!providerId) return 0;
  const rate = rateForProvider(providerId);
  if (rate?.pricingModel !== "plan") return 0;
  const plan = rate.plans.find((item) => item.planKey === DEFAULT_PLAN_KEY);
  if (!plan || plan.includedChecks <= 0) return 0;
  return plan.monthlyPriceCents / plan.includedChecks;
}

export function defaultCostPerCheckCents(
  providerId: string | undefined,
  depth: SerpDepth,
  options?: FlatPerCheckCostOptions,
): number {
  if (!providerId) return 0;
  const rate = rateForProvider(providerId);
  if (!rate) return 0;
  if (rate.pricingModel === "plan") {
    return Number((defaultCostPerBillingUnitCents(providerId) * pagesPerCheck(depth)).toFixed(6));
  }
  const option = rate.options.find((item) => item.key === DEFAULT_FLAT_OPTION_KEY);
  return option ? flatPerCheckCostCents(option, depth, options) : 0;
}

export function estimatedRankCheckCostCents(
  providerId: string | undefined,
  depth: SerpDepth,
  configuredCostCents: unknown,
  context: ProviderRateContext,
  options: RankCheckCostEstimateOptions = {},
): number | null {
  if (context.nativeRankCosts && context.nativeRankCosts.provider === providerId)
    return context.nativeRankCosts.centsByDepth[depth] ?? null;
  let manualAmountCents: unknown = context.manualAmountCents;
  if (configuredCostCents != null) {
    const configured = Number(configuredCostCents);
    if (!Number.isFinite(configured) || configured < 0) return null;
    manualAmountCents = configured;
  }
  const listRate = providerId ? rateForProvider(providerId) : null;
  const resolved = resolveProviderRate({
    entries: context.entries,
    list: listRate
      ? {
          amountCents: defaultCostPerCheckCents(providerId, depth, options),
          checkedAt: new Date(`${listRate.checkedAt}T00:00:00.000Z`),
        }
      : null,
    manualAmountCents,
  });

  if (!("amountCents" in resolved)) return null;
  if (resolved.source !== "measured" || options.measuredRateBaselineDepth === undefined) {
    return resolved.amountCents;
  }

  const baselineCostCents = defaultCostPerCheckCents(
    providerId,
    options.measuredRateBaselineDepth,
    options,
  );
  const depthCostCents = defaultCostPerCheckCents(providerId, depth, options);
  if (
    !Number.isFinite(baselineCostCents) ||
    !Number.isFinite(depthCostCents) ||
    baselineCostCents <= 0 ||
    depthCostCents <= 0
  ) {
    return null;
  }

  return Number(((resolved.amountCents * depthCostCents) / baselineCostCents).toFixed(6));
}
