import type { ActionPaymentOption, ActionPaymentQuote } from "@/lib/action-payment/contract";
import type {
  AnalyzeDomainOverviewAction,
  LoadDomainHistoryAction,
  LoadDomainKeywordsPageAction,
  LoadDomainPagesPageAction,
  SaveSelectedKeywordsAction,
} from "@/lib/actions/domain-overview";
import type {
  DomainOverviewOutcome,
  DomainOverviewReport,
  DomainOverviewScope,
  DomainRecentTarget,
} from "@/lib/domain-overview/types";
import { normalizeDomain } from "@/lib/domains/normalize";
import { budgetDenialReason } from "@/lib/metering/budget-denial";
import { type ResearchScope, researchScopeKey } from "@/lib/research/scope";
import { getDomain } from "tldts";

export type DomainOverviewPageContext = {
  canTrackCompetitor?: boolean;
  catalogScopes: ResearchScope[];
  competitorDomains: string[];
  costContext: { capCents: number; spentCents: number; timezone?: string };
  defaultTarget: string;
  providerStatus: "connected" | "needs_reauth" | "no_provider";
  supportingProviders?: string[];
  recentTargets: DomainRecentTarget[];
  trackedScopes: ResearchScope[];
};

export type DomainOverviewEstimateView = {
  payment?: ActionPaymentQuote;
  paymentOptions?: ActionPaymentOption[];
  cached: boolean;
  costCents: number | null;
  freshCostCents: number | null;
  historyCostCents: number | null;
  keywordPageCostCents: number | null;
  loading: boolean;
  pagePageCostCents: number | null;
  valid: boolean;
};

export type DomainOverviewUiState =
  | "usage_reconciliation_required"
  | "budget_missing"
  | "wallet_budget_exhausted"
  | "budget_exhausted"
  | "empty"
  | "idle"
  | "in_progress"
  | "loading"
  | "lookup_failed"
  | "needs_reauth"
  | "no_data"
  | "no_provider"
  | "partial"
  | "rate_limited"
  | "cost_limit_exceeded"
  | "snapshot_expired"
  | "unsupported_location";

export type DomainOverviewTransportFailure = {
  charged: null;
  ok: false;
  reason: "lookup_failed";
};

export type DomainOverviewUiOutcome = DomainOverviewOutcome | DomainOverviewTransportFailure;

export function workspaceEstimateInput(
  projectId: string,
  target: string,
  researchScope: ReturnType<typeof supportedResearchScope>,
  domainScope?: DomainOverviewScope,
  paymentOption?: ActionPaymentOption,
) {
  if (!researchScope) return { estimateOnly: true as const, projectId, target };
  return {
    ...estimateInput({ domainScope, projectId, researchScope, target }),
    ...(paymentOption ? { paymentOptionId: paymentOption.id } : {}),
  };
}

export type AddDomainOverviewCompetitorAction = (input: {
  domain: string;
  projectId: string;
}) => Promise<unknown>;

export type DomainOverviewWorkspaceProps = {
  addCompetitorAction?: AddDomainOverviewCompetitorAction;
  analyzeAction: AnalyzeDomainOverviewAction;
  context: DomainOverviewPageContext;
  initialEstimate: DomainOverviewEstimateView;
  initialOutcome: DomainOverviewOutcome | null;
  initialScope?: DomainOverviewScope;
  initialTarget?: string;
  loadHistoryAction: LoadDomainHistoryAction;
  loadKeywordsPageAction: LoadDomainKeywordsPageAction;
  loadPagesPageAction: LoadDomainPagesPageAction;
  projectId: string;
  projectRef: string;
  researchScope?: ResearchScope | null;
  saveSelectedKeywordsAction?: SaveSelectedKeywordsAction;
};

export const EMPTY_DOMAIN_OVERVIEW_ESTIMATE: DomainOverviewEstimateView = {
  cached: false,
  costCents: null,
  freshCostCents: null,
  historyCostCents: null,
  keywordPageCostCents: null,
  loading: false,
  pagePageCostCents: null,
  valid: false,
};

export function estimateView(outcome: DomainOverviewOutcome | null): DomainOverviewEstimateView {
  if (!outcome?.ok || !("estimate" in outcome)) return EMPTY_DOMAIN_OVERVIEW_ESTIMATE;
  return {
    cached: outcome.cached,
    payment: outcome.payment,
    paymentOptions: outcome.paymentOptions,
    costCents: outcome.estimatedCostCents,
    freshCostCents: outcome.freshEstimatedCostCents,
    historyCostCents: outcome.historyEstimatedCostCents,
    keywordPageCostCents: outcome.keywordPageEstimatedCostCents,
    loading: false,
    pagePageCostCents: outcome.pagePageEstimatedCostCents,
    valid: true,
  };
}

export function reportFrom(outcome: DomainOverviewUiOutcome | null): DomainOverviewReport | null {
  return outcome?.ok && !("estimate" in outcome) ? outcome : null;
}

export function domainOverviewReportIdentity(report: DomainOverviewReport | null) {
  if (!report) return "";
  return JSON.stringify([
    report.provider,
    report.target,
    report.scope,
    report.locationCode,
    report.languageCode,
    report.fetchedAt,
    report.sourceSnapshotAt,
  ]);
}

export function detectedDomainScope(value: string): DomainOverviewScope | null {
  const hostname = normalizeDomain(value);
  const registrable = hostname ? getDomain(hostname, { allowPrivateDomains: false }) : null;
  if (!hostname || !registrable) return null;
  return hostname === registrable ? "root" : "subdomain";
}

export function failureState(
  outcome: DomainOverviewUiOutcome | null,
): DomainOverviewUiState | null {
  if (!outcome || outcome.ok) return null;
  if (outcome.reason === "wallet_budget_exhausted") return "wallet_budget_exhausted";
  if (outcome.reason === "budget_exhausted")
    return budgetDenialReason(outcome) ?? "budget_exhausted";
  if (outcome.reason === "needs_reauth") return "needs_reauth";
  if (outcome.reason === "no_source") return "no_provider";
  if (outcome.reason === "unsupported_location") return "unsupported_location";
  if (outcome.reason === "in_progress") return "in_progress";
  if (outcome.reason === "rate_limited") return "rate_limited";
  if (outcome.reason === "cost_limit_exceeded") return "cost_limit_exceeded";
  if (outcome.reason === "snapshot_expired") return "snapshot_expired";
  return "lookup_failed";
}

export function failureCharge(outcome: DomainOverviewUiOutcome | null): boolean | null {
  if (!outcome || outcome.ok) return null;
  return "charged" in outcome ? outcome.charged : outcome.costCents > 0;
}

export function failureResetAt(outcome: DomainOverviewUiOutcome | null) {
  return outcome && !outcome.ok && "resetAt" in outcome ? outcome.resetAt : undefined;
}

export function supportedResearchScope(
  scope: ResearchScope | null,
): (ResearchScope & { providerLocationCode: number }) | null {
  return scope?.providerLocationCode == null
    ? null
    : (scope as ResearchScope & { providerLocationCode: number });
}

export function reportUrl(input: {
  domainScope?: DomainOverviewScope;
  projectRef: string;
  researchScope: ResearchScope;
  target: string;
}) {
  const params = new URLSearchParams({
    domain: input.target,
    researchScope: researchScopeKey(input.researchScope),
  });
  if (input.domainScope) params.set("scope", input.domainScope);
  return `/app/${encodeURIComponent(input.projectRef)}/domain-overview?${params.toString()}`;
}

export function estimateInput(input: {
  domainScope?: DomainOverviewScope;
  projectId: string;
  researchScope: ResearchScope & { providerLocationCode: number };
  target: string;
}) {
  return {
    countryCode: input.researchScope.countryCode,
    estimateOnly: true,
    fresh: false,
    languageCode: input.researchScope.languageCode,
    locationCode: input.researchScope.providerLocationCode,
    projectId: input.projectId,
    scopeOverride: input.domainScope,
    target: input.target,
  };
}

export function effectiveDomainOverviewTarget(
  value: string,
  scopeOverride?: DomainOverviewScope,
): { scope: DomainOverviewScope; target: string } | null {
  const hostname = normalizeDomain(value);
  const registrable = hostname ? getDomain(hostname, { allowPrivateDomains: false }) : null;
  if (!hostname || !registrable) return null;
  const detected: DomainOverviewScope = hostname === registrable ? "root" : "subdomain";
  const scope = detected === "root" ? "root" : (scopeOverride ?? detected);
  return { scope, target: scope === "root" ? registrable : hostname };
}

export function effectiveDomainOverviewIdentity(
  value: string,
  scopeOverride?: DomainOverviewScope,
) {
  const resolved = effectiveDomainOverviewTarget(value, scopeOverride);
  return resolved ? `${resolved.scope}:${resolved.target}` : `raw:${value.trim().toLowerCase()}`;
}

export function domainOverviewScopeForTarget(
  nextTarget: string,
  currentScope?: DomainOverviewScope,
) {
  return detectedDomainScope(nextTarget) === "root" ? undefined : currentScope;
}

export function resolveDomainQuickPick(
  currentTarget: string,
  currentScope: DomainOverviewScope | undefined,
  domain: string,
) {
  const nextScope: DomainOverviewScope | undefined = undefined;
  const changed =
    effectiveDomainOverviewIdentity(domain, nextScope) !==
    effectiveDomainOverviewIdentity(currentTarget, currentScope);
  return { changed, nextScope };
}

export function filterDomainRecentTargets(
  recentTargets: readonly DomainRecentTarget[],
  activeResearchScope: (ResearchScope & { providerLocationCode: number }) | null,
) {
  return recentTargets.filter(
    (recent) =>
      activeResearchScope &&
      recent.locationCode === activeResearchScope.providerLocationCode &&
      recent.languageCode === activeResearchScope.languageCode,
  );
}

export function domainOverviewBlockedState(
  providerStatus: DomainOverviewPageContext["providerStatus"],
  researchScope: ResearchScope | null,
  activeResearchScope: (ResearchScope & { providerLocationCode: number }) | null,
  outcome: DomainOverviewUiOutcome | null,
) {
  if (providerStatus === "no_provider") return "no_provider" as const;
  if (providerStatus === "needs_reauth") return "needs_reauth" as const;
  if (!researchScope?.researchAvailable || !activeResearchScope)
    return "unsupported_location" as const;
  return failureState(outcome);
}

export function cacheHoursRemaining(cachedUntil: string, now = new Date()) {
  return Math.max(0, Math.ceil((new Date(cachedUntil).getTime() - now.getTime()) / 3_600_000));
}
