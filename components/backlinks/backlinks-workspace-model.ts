import type {
  ActionPaymentOption,
  ActionPaymentQuote,
  ActionPaymentReceipt,
} from "@/lib/action-payment/contract";
import type {
  AnalyzeBacklinksAction,
  AnalyzeBacklinksActionInput,
  LoadMoreBacklinkRowsAction,
  LoadReferringDomainsAction,
} from "@/lib/actions/backlinks";
import type { BacklinksSnapshot } from "@/lib/backlinks/types";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import type { BacklinksView } from "./backlinks-table-model";

export type BacklinksLimit = 100 | 300 | 500 | 1000;

export type BacklinksAnalyzeRequest = {
  fallbackOnCostLimit?: boolean;
  fresh?: boolean;
  overrides?: Omit<Partial<AnalyzeBacklinksActionInput>, "target">;
  target?: string;
};

export type BacklinksEstimateView = {
  payment?: ActionPaymentQuote;
  paymentOptions?: ActionPaymentOption[];
  cached: boolean;
  costCents: number | null;
  loading: boolean;
  valid: boolean;
};

export type RecentBacklinksTarget = {
  payment?: ActionPaymentReceipt;
  originalPayment?: ActionPaymentReceipt;
  cachedUntil: string;
  fetchedAt: string;
  includeSubdomains: boolean;
  provider?: string;
  resultLimit: BacklinksLimit;
  target: string;
  targetScope: BacklinkTargetScope;
};

type BacklinksWorkspaceContext = {
  cacheTtlSeconds: number;
  canTrackCompetitor?: boolean;
  competitorDomains?: string[];
  costContext: {
    capCents: number;
    spentCents: number;
  };
  defaultTarget: string;
  providerStatus: "connected" | "needs_reauth" | "no_provider";
  supportingProviders?: string[];
  providers?: { label: string; value: string }[];
  recentTargets: RecentBacklinksTarget[];
};

export type BacklinksWorkspaceProps = {
  addCompetitorAction?: (input: { domain: string; projectId: string }) => Promise<unknown>;
  analyzeAction: AnalyzeBacklinksAction;
  context: BacklinksWorkspaceContext;
  initialEstimate?: BacklinksEstimateView;
  initialScope?: BacklinkTargetScope;
  initialSnapshot?: BacklinksSnapshot | null;
  initialTarget?: string;
  initialView?: BacklinksView;
  loadMoreAction: LoadMoreBacklinkRowsAction;
  loadReferringDomainsAction?: LoadReferringDomainsAction;
  projectId: string;
};

export const EMPTY_BACKLINKS_ESTIMATE: BacklinksEstimateView = {
  cached: false,
  costCents: null,
  loading: false,
  valid: false,
};

export function recentTargetKey(target: RecentBacklinksTarget) {
  return [
    target.target,
    target.targetScope,
    target.provider ?? "unknown",
    target.includeSubdomains ? "subdomains" : "no-subdomains",
  ].join(":");
}

const VALID_BACKLINKS_LIMITS: readonly BacklinksLimit[] = [100, 300, 500, 1000];

export function initialBacklinksLimit(
  snapshot: BacklinksSnapshot | null | undefined,
): BacklinksLimit {
  if (!snapshot?.rows.length) return 100;
  return VALID_BACKLINKS_LIMITS.find((limit) => limit >= snapshot.fetchedRowCount) ?? 1000;
}

export function scopeLabel(scope: BacklinkTargetScope) {
  return scope === "site" ? "whole site" : "exact page";
}

export function buildBacklinksRequestInput(
  base: {
    includeSubdomains: boolean;
    paymentOption?: ActionPaymentOption;
    projectId: string;
    provider?: string;
    resultLimit: BacklinksLimit;
    scope: BacklinkTargetScope;
  },
  target: string,
  overrides: Partial<AnalyzeBacklinksActionInput> = {},
): AnalyzeBacklinksActionInput {
  return {
    includeSubdomains: base.includeSubdomains,
    mode: "as_is",
    projectId: base.projectId,
    ...(base.provider ? { provider: base.provider } : {}),
    ...(base.paymentOption
      ? { paymentOptionId: base.paymentOption.id, provider: base.paymentOption.providerId }
      : {}),
    resultLimit: base.resultLimit,
    target,
    targetScope: base.scope,
    ...overrides,
  };
}

export function upsertRecentBacklinksTarget(
  current: readonly RecentBacklinksTarget[],
  next: RecentBacklinksTarget,
) {
  const key = recentTargetKey(next);
  return [next, ...current.filter((item) => recentTargetKey(item) !== key)].slice(0, 5);
}

export function removeRecentBacklinksTarget(
  current: readonly RecentBacklinksTarget[],
  target: RecentBacklinksTarget,
) {
  const key = recentTargetKey(target);
  return current.filter((item) => recentTargetKey(item) !== key);
}

export function recentTargetAnalysisRequest(
  recent: RecentBacklinksTarget,
): BacklinksAnalyzeRequest {
  return {
    fallbackOnCostLimit: true,
    overrides: {
      includeSubdomains: recent.includeSubdomains,
      maxCostCents: 0,
      ...(recent.provider ? { provider: recent.provider } : {}),
      resultLimit: recent.resultLimit,
      targetScope: recent.targetScope,
    },
    target: recent.target,
  };
}

const EXPLICIT_PROTOCOL = /^[a-z][a-z\d+.-]*:\/\//i;

export function effectiveBacklinksIdentity(value: string, scope: BacklinkTargetScope): string {
  const trimmed = value.trim();
  if (!trimmed) return `raw:${scope}:`;
  const candidate = EXPLICIT_PROTOCOL.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return `raw:${scope}:${trimmed}`;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return `raw:${scope}:${trimmed}`;
  }
  if (url.username || url.password) {
    return `raw:${scope}:${trimmed}`;
  }
  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (!hostname) return `raw:${scope}:${trimmed}`;
  if (scope === "site") {
    return `site:${hostname.replace(/^www\./, "")}`;
  }
  if (trimmed.includes("?") || trimmed.includes("#") || url.search || url.hash) {
    return `raw:${scope}:${trimmed}`;
  }
  const port = url.port ? `:${url.port}` : "";
  const path =
    !url.pathname || url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "") || "/";
  return `page:${url.protocol}//${hostname}${port}${path}`;
}

export function activeBacklinksQuickPickTarget(
  target: string,
  scope: BacklinkTargetScope,
): string | null {
  if (scope !== "site") return null;
  const identity = effectiveBacklinksIdentity(target, "site");
  return identity.startsWith("site:") ? identity.slice("site:".length) : null;
}

export function isSameSiteQuickPick(target: string, scope: BacklinkTargetScope, domain: string) {
  return (
    scope === "site" &&
    effectiveBacklinksIdentity(domain, "site") === effectiveBacklinksIdentity(target, scope)
  );
}

export function recentTargetOverrides(recent: RecentBacklinksTarget, fallbackProvider?: string) {
  const scope = recent.targetScope;
  const includeSubdomains = scope === "site" && recent.includeSubdomains;
  const provider = recent.provider ?? fallbackProvider;
  return {
    cachedFresh: new Date(recent.cachedUntil).getTime() > Date.now(),
    includeSubdomains,
    overrides: { includeSubdomains, provider, resultLimit: recent.resultLimit, targetScope: scope },
    provider,
    scope,
  };
}
