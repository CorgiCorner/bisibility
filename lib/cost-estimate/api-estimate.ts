import { centsToDollars } from "@/lib/format/currency";
import { maxRankCheckCostCents, rankCheckMaxReads } from "@/lib/rank-check/second-read";
import { DEFAULT_SERP_DEPTH } from "@/lib/serp/constants";
import type { CostEstimateData, CostEstimateQuery } from "./api-contract";
import {
  estimateCost,
  type FlatRateOption,
  flatPerCheckCostCents,
  frequencyFromRankCheckFrequency,
  type ProviderPlan,
  type ProviderRate,
} from "./estimate";
import { scheduledRunsPerMonth } from "./project-estimate";

/**
 * One option's price facts. `top_100_check_cost_*` is one read including the altered-results
 * surcharge page; `max_reads` and `max_top_100_check_cost_*` say what a check may cost at most,
 * because a DataForSEO check may be read twice (see lib/rank-check/second-read.ts).
 */
export function optionResponse(option: FlatRateOption, providerId: string) {
  const perCheckCostCents = flatPerCheckCostCents(option, DEFAULT_SERP_DEPTH);
  const maxReads = rankCheckMaxReads({ hosted: true, provider: providerId });
  const maxPerCheckCostCents = maxRankCheckCostCents(perCheckCostCents, maxReads);
  return {
    additional_page_cost_cents: option.additionalPageCostCents,
    additional_page_cost_usd: centsToDollars(option.additionalPageCostCents),
    fixed_surcharge_cents: option.fixedSurchargeCents ?? 0,
    fixed_surcharge_usd: centsToDollars(option.fixedSurchargeCents ?? 0),
    key: option.key,
    max_reads: maxReads,
    max_top_100_check_cost_cents: maxPerCheckCostCents,
    max_top_100_check_cost_usd: centsToDollars(maxPerCheckCostCents),
    label: option.label,
    short_label: option.shortLabel,
    turnaround: option.turnaround,
    top_100_check_cost_cents: perCheckCostCents,
    top_100_check_cost_usd: centsToDollars(perCheckCostCents),
    unit_cost_cents: option.unitCostCents,
    unit_cost_usd: centsToDollars(option.unitCostCents),
  };
}

export function planResponse(plan: ProviderPlan) {
  return {
    included_checks: plan.includedChecks,
    label: plan.label,
    monthly_price_cents: plan.monthlyPriceCents,
    monthly_price_usd: centsToDollars(plan.monthlyPriceCents),
    plan_key: plan.planKey,
  };
}

export function estimateForQuery(query: CostEstimateQuery, rate: ProviderRate): CostEstimateData {
  const runs = scheduledRunsPerMonth(query.frequency, query.cron_expression);
  const estimate = estimateCost(
    {
      depth: query.depth,
      deviceCount: query.devices,
      keywordCount: query.keywords,
      locationCount: query.locations,
      frequency: frequencyFromRankCheckFrequency(query.frequency),
    },
    rate,
    { optionKey: query.option, planKey: query.plan },
    runs ?? 0,
  );
  return {
    checks_per_run: estimate.checksPerRun,
    depth: query.depth,
    billing_units_per_check: estimate.billingUnitsPerCheck,
    result_pages_per_run: estimate.checksPerRun * estimate.billingUnitsPerCheck,
    runs_per_month: runs,
    effective_cost_per_check_cents: runs === null ? null : estimate.effectiveCostPerCheckCents,
    exceeds_largest_plan: estimate.exceedsLargestPlan,
    exceeds_selected_plan: estimate.exceedsSelectedPlan,
    monthly_checks: runs === null ? null : estimate.monthlyChecks,
    monthly_billing_units: runs === null ? null : estimate.monthlyBillingUnits,
    monthly_cost_cents: runs === null ? null : estimate.monthlyCostCents,
    monthly_cost_usd: runs === null ? null : centsToDollars(estimate.monthlyCostCents),
    provider_id: rate.providerId,
    pricing_model: rate.pricingModel,
    rate_checked_at: rate.checkedAt,
    rate_source_url: rate.sourceUrl,
    ...(estimate.selectedOption
      ? { selected_option: optionResponse(estimate.selectedOption, rate.providerId) }
      : {}),
    ...(estimate.selectedPlan && runs !== null
      ? { selected_plan: planResponse(estimate.selectedPlan) }
      : {}),
  };
}
