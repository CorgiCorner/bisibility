import type {
  PresentedRankCheckFailureCode,
  RankCheckNeutralFailureCode,
} from "@/lib/rank-check/failure-presentation";

const bisibilityErrors = {
  provider_billing: "providerBilling",
  provider_capacity_unavailable: "capacityUnavailable",
  provider_auth: "credentialsRejected",
  provider_account_restricted: "accountRestricted",
  provider_validation: "invalidRequest",
  provider_rate_limited: "requestLimit",
  provider_transient: "temporaryFailure",
  provider_usage_unconfirmed: "usageUnconfirmed",
  send_unconfirmed: "resultUnconfirmed",
  provider_unresolved_redirects: "unresolvedRedirects",
  provider_result_unusable: "unusableResult",
  organic_depth_not_covered: "incompleteDepth",
  organic_result_unclassifiable: "unclassifiedResult",
  rank_check_deferred: "checkDeferred",
} as const satisfies Record<
  | PresentedRankCheckFailureCode
  | RankCheckNeutralFailureCode
  | "provider_usage_unconfirmed"
  | "send_unconfirmed",
  string
>;

// SERP task statuses and HTTP response statuses are separate namespaces.
// https://docs.dataforseo.com/v3/appendix/errors/
const dataForSeoTaskErrors = {
  "40100": "credentialsRejected",
  "40101": "searchEngineError",
  "40102": "noSearchResults",
  "40103": "taskFailed",
  "40104": "verifyAccount",
  "40105": "taskDeleted",
  "40106": "partialResults",
  "40200": "providerBilling",
  "40201": "accountRestricted",
  "40202": "requestLimit",
  "40203": "costLimit",
  "40209": "concurrencyLimit",
  "40210": "insufficientFunds",
  "40401": "resourceMissing",
  "40403": "resultsExpired",
  "40501": "invalidRequest",
  "50000": "providerServerError",
  "50301": "upstreamUnavailable",
  "50401": "providerTimeout",
} as const;

const dataForSeoHttpErrors = {
  "401": "credentialsRejected",
  "402": "providerBilling",
  "404": "resourceMissing",
  "500": "providerServerError",
} as const;

// https://serpapi.com/api-status-and-error-codes
const serpApiHttpErrors = {
  "400": "invalidRequest",
  "401": "credentialsRejected",
  "403": "permissionDenied",
  "404": "resourceMissing",
  "410": "resultsExpired",
  "429": "serpApiRequestLimit",
  "500": "providerServerError",
  "503": "providerServerError",
} as const;

function lookup<T extends Readonly<Record<string, string>>>(entries: T, code: string) {
  return Object.hasOwn(entries, code) ? entries[code as keyof T] : undefined;
}

export function bisibilityErrorHelpKey(code: string) {
  return lookup(bisibilityErrors, code);
}

export function providerErrorHelpKey(provider: string | null, kind: "task" | "http", code: string) {
  if (provider === "dataforseo")
    return kind === "task"
      ? lookup(dataForSeoTaskErrors, code)
      : lookup(dataForSeoHttpErrors, code);
  if (provider === "serpapi" && kind === "http") return lookup(serpApiHttpErrors, code);
}

export function providerStatusFromSavedMessage(provider: string | null, message: string | null) {
  // Older checks retained only the provider's canonical message, not the numeric status.
  // https://dataforseo.com/help-center/what-does-the-40101-error-mean
  return provider === "dataforseo" && /^internal se server error\.?$/i.test(message?.trim() ?? "")
    ? "40101"
    : null;
}
