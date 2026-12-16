import { normalizeDomain } from "@/lib/domains/normalize";
import { ProviderCallError } from "@/lib/providers/call-error";
import type { ProviderErrorCode } from "@/lib/providers/provider-error-code";
import { redactProviderResponse } from "@/lib/providers/provider-response";
import type {
  ProviderCredentials,
  ProviderTestResult,
  SerpProvider,
  SerpRankInput,
} from "@/lib/providers/types";
import { resolveProviderSerpStopOnMatch } from "@/lib/serp/constants";
import { createDataForSeoBacklinksMethods } from "./dataforseo-backlinks";
import {
  DATA_FOR_SEO_OK_STATUS,
  dataForSeoBillingStatusCode,
  dataForSeoLabsLocationParams,
  envelopeMessage,
  envelopeOk,
  extractDataForSeoBalance,
  requestAuthenticatedEnvelope,
  requestEnvelope,
  requireDataForSeoLogin,
} from "./dataforseo-client";
import { createDataForSeoDomainMethods } from "./dataforseo-domain";
import {
  DataForSeoBillingError,
  DataForSeoError,
  DataForSeoUnsupportedLocationError,
  DataForSeoValidationError,
  messageWithSentParameters,
  redactedMessage,
  validationFailure,
} from "./dataforseo-errors";
import { createDataForSeoLabsClient } from "./dataforseo-labs-client";
import {
  DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS,
  dataForSeoOrganicCandidates,
  dataForSeoOrganicDecision,
  dataForSeoRankedKeywordsPage,
  dataForSeoRawPayload,
  dataForSeoResponseCostCents,
} from "./dataforseo-payload";
import { dataForSeoRankRequest, dataForSeoRankTask } from "./dataforseo-rank-request";
import { dataForSeoRedirectTransport } from "./dataforseo-redirect-transport";
import { createDataForSeoResearchMethods } from "./dataforseo-research";
import {
  createTimedAbortSignal,
  dataForSeoLiveTimeoutMs,
  remainingBudgetMs,
} from "./execution-budget";
import { dataForSeoObservationRun } from "./observation-extract-dataforseo";
import { resolveDataForSeoCoverageDecision } from "./organic-coverage";
import { isRedirectRow, resolveRedirectRows, unresolvedRows } from "./redirect-resolution";
import { dataForSeoSentScope } from "./web-local-proof";

const USER_DATA_URL = "https://api.dataforseo.com/v3/appendix/user_data";
const RANKED_KEYWORDS_URL =
  "https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live";
const LABS_STATUS_URL = "https://api.dataforseo.com/v3/dataforseo_labs/status";
// Full rank checks run inside Temporal; fresh Google /goto URLs can take ~35-55s server-side.
const LIVE_REDIRECT_TIMEOUT_MS = 120_000;
const LIVE_REDIRECT_BATCH_TIMEOUT_MS = 65_000;
const PREVIEW_REDIRECT_TIMEOUT_MS = 20_000;
const PREVIEW_REDIRECT_BATCH_TIMEOUT_MS = 15_000;
const LIVE_REDIRECT_BATCH_SIZE = 6;
const LIVE_REDIRECT_CONCURRENCY = 8;

export { DataForSeoUnsupportedLocationError } from "./dataforseo-errors";

function classifyDataForSeoError(error: unknown): ProviderErrorCode {
  if (error instanceof ProviderCallError && error.code === "provider_account_restricted")
    return error.code;
  if (error instanceof DataForSeoBillingError) return "provider_billing";
  if (error instanceof DataForSeoValidationError) return "provider_validation";
  if (error instanceof DataForSeoError) {
    const status = error.httpStatus;
    if (status === 402) return "provider_billing";
    if (status === 401 || status === 403) return "provider_auth";
    if (status === 429) return "provider_rate_limited";
    if (error.statusCode === 40501 || error.statusCode === 40506 || error.statusCode === 40507) {
      return "provider_validation";
    }
    const message = error.message.toLowerCase();
    if (/payment required|negative balance|insufficient funds?/.test(message)) {
      return "provider_billing";
    }
  }
  return "provider_transient";
}

function withProviderErrorCode<T extends ProviderCallError>(error: T): T {
  error.code = classifyDataForSeoError(error);
  return error;
}

const { request: requestLabs, requestStatus: requestLabsStatus } = createDataForSeoLabsClient({
  envelopeMessage,
  envelopeOk,
  requestAuthenticatedEnvelope,
  statusUrl: LABS_STATUS_URL,
});
const researchMethods = createDataForSeoResearchMethods({
  locationParams: dataForSeoLabsLocationParams,
  request: requestLabs,
});
const domainMethods = createDataForSeoDomainMethods({
  locationParams: dataForSeoLabsLocationParams,
  request: requestLabs,
  requestStatus: requestLabsStatus,
});

async function fetchDataForSeoRank(input: SerpRankInput) {
  const credentials = input.credentials ?? {};
  const payload = dataForSeoRankTask(input);
  const stopOnMatch = resolveProviderSerpStopOnMatch(
    "dataforseo",
    input.stopOnMatch,
    payload.depth,
  );
  const native = dataForSeoRankRequest(input);
  const sentScope = dataForSeoSentScope(payload, input.location);
  const requestTimeoutMs = remainingBudgetMs(
    input.deadlineAtMs,
    dataForSeoLiveTimeoutMs(payload.depth),
  );
  const data = await requestEnvelope(
    native.url,
    {
      ...native,
      headers: { ...native.headers, Authorization: requireDataForSeoLogin(credentials) },
    },
    credentials,
    requestTimeoutMs,
    input.signal,
  );
  const task = data.tasks?.[0];

  const noSearchResults =
    data.status_code === DATA_FOR_SEO_OK_STATUS &&
    task?.status_code === DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS;
  const partial =
    data.status_code === DATA_FOR_SEO_OK_STATUS &&
    data.tasks?.length === 1 &&
    task?.status_code === 40106 &&
    Array.isArray(task.result) &&
    task.result.some((result) => Array.isArray(result.items) && result.items.length > 0);
  if (!task || (!envelopeOk(data) && !noSearchResults && !partial)) {
    const billingStatusCode = dataForSeoBillingStatusCode(data);
    const rawMessage =
      !task && data.status_code === DATA_FOR_SEO_OK_STATUS
        ? "DataForSEO SERP response did not include a task."
        : envelopeMessage(data);
    const message = validationFailure(rawMessage)
      ? messageWithSentParameters(rawMessage, payload, credentials)
      : redactedMessage(rawMessage, credentials);
    const costCents = dataForSeoResponseCostCents(data);
    if (data.status_code === 40201 || task?.status_code === 40201) {
      throw new ProviderCallError(message, costCents, "provider_account_restricted");
    }
    if (billingStatusCode !== undefined) throw new DataForSeoBillingError(message, costCents);
    const statusCode =
      task?.status_code !== undefined && task.status_code !== DATA_FOR_SEO_OK_STATUS
        ? task.status_code
        : data.status_code !== DATA_FOR_SEO_OK_STATUS
          ? data.status_code
          : undefined;
    throw new DataForSeoError(message, false, undefined, costCents, {
      statusCode,
      statusMessage: rawMessage,
    });
  }

  const items = noSearchResults
    ? []
    : Array.isArray(task.result)
      ? task.result.flatMap((result) => result.items ?? [])
      : [null];
  const sourceDecision = dataForSeoOrganicDecision(items, input.domain, payload.depth);
  const redirectTimeoutMs = remainingBudgetMs(
    input.deadlineAtMs,
    input.allowIncompleteResults ? PREVIEW_REDIRECT_TIMEOUT_MS : LIVE_REDIRECT_TIMEOUT_MS,
  );
  const redirectBatchTimeoutMs = Math.min(
    redirectTimeoutMs,
    input.allowIncompleteResults
      ? PREVIEW_REDIRECT_BATCH_TIMEOUT_MS
      : LIVE_REDIRECT_BATCH_TIMEOUT_MS,
  );
  let resolution: Awaited<ReturnType<typeof resolveRedirectRows>>;
  if (items.some(isRedirectRow)) {
    const redirectAbort = createTimedAbortSignal(redirectTimeoutMs, input.signal);
    try {
      resolution = await resolveRedirectRows(
        items,
        dataForSeoRedirectTransport(credentials, redirectBatchTimeoutMs, redirectAbort.signal),
        {},
        { batchSize: LIVE_REDIRECT_BATCH_SIZE, concurrency: LIVE_REDIRECT_CONCURRENCY },
      );
    } finally {
      redirectAbort.cleanup();
    }
  } else {
    resolution = unresolvedRows(items);
  }
  const candidateDecision =
    resolution.candidates === items
      ? sourceDecision
      : dataForSeoOrganicDecision(resolution.candidates, input.domain, payload.depth);
  const { decision, partialCoverage } = resolveDataForSeoCoverageDecision({
    allowIncompleteResults: input.allowIncompleteResults,
    candidateDecision,
    candidates: dataForSeoOrganicCandidates(resolution.candidates),
    costCents: dataForSeoResponseCostCents(data),
    depth: payload.depth,
    hasUnresolvedRedirects: resolution.resolutions.some((row) => row.status === "unresolved"),
  });
  const checkedAt = new Date();
  return {
    billingUnits: 1,
    ...(input.captureProviderResponse ? { providerResponse: redactProviderResponse(data) } : {}),
    checkedAt,
    costCents: dataForSeoResponseCostCents(data),
    position: decision.position,
    rankingUrl: decision.rankingUrl,
    raw: {
      ...dataForSeoRawPayload(resolution.candidates, decision, data),
      ...(resolution.resolutions.some((row) => row.status !== "not_redirect")
        ? { redirect_resolutions: resolution.resolutions }
        : {}),
    },
    observation: dataForSeoObservationRun({
      providerResults: task.result,
      sentScope,
      ...(partialCoverage ? { completeThrough: partialCoverage.completeThrough } : {}),
      completeness:
        stopOnMatch && decision.outcome === "match"
          ? "truncated_by_stop_on_match"
          : stopOnMatch || partial || partialCoverage || decision.outcome === "indeterminate"
            ? "unknown"
            : "complete",
      configuredScope: {
        device: input.device,
        language: input.location.hl,
        location: input.location.primaryGeoName,
      },
      effectiveScope: null,
      executedAt: checkedAt,
      items: resolution.candidates,
      requestPolicy: {
        depth: payload.depth,
        findTargetsIn: null,
        forcedAiOverview: false,
        stopOnMatch,
      },
    }),
  };
}

export const dataForSeoProvider: SerpProvider = {
  payment: { unit: { kind: "currency", code: "USD" }, basis: "provider_cost" },
  id: "dataforseo",
  label: "DataForSEO",

  async testConnection(creds: ProviderCredentials): Promise<ProviderTestResult> {
    try {
      const data = await requestEnvelope(
        USER_DATA_URL,
        {
          headers: { Authorization: requireDataForSeoLogin(creds) },
        },
        creds,
      );
      const ok = data.status_code === DATA_FOR_SEO_OK_STATUS;

      return {
        ok,
        message: ok ? "Connected." : (data.status_message ?? "DataForSEO connection test failed."),
        balance: extractDataForSeoBalance(data),
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : "DataForSEO connection test failed.",
      };
    }
  },

  async fetchRank(input: SerpRankInput) {
    try {
      return await fetchDataForSeoRank(input);
    } catch (error) {
      if (error instanceof ProviderCallError) throw withProviderErrorCode(error);
      throw error;
    }
  },

  async fetchRankedKeywords(credentials, input) {
    const domain = normalizeDomain(input.domain);
    if (!domain) throw new DataForSeoUnsupportedLocationError("The project domain is invalid.");
    const marketParams =
      input.locationCode === undefined
        ? dataForSeoLabsLocationParams(input.location)
        : {
            language_code: input.languageCode ?? input.location.hl,
            location_code: input.locationCode,
          };
    const data = await requestLabs(RANKED_KEYWORDS_URL, credentials, {
      ...marketParams,
      limit: Math.min(input.limit, 1_000),
      offset: input.offset,
      order_by: ["ranked_serp_element.serp_item.etv,desc"],
      ...(input.tag ? { tag: input.tag } : {}),
      target: domain,
    });
    return dataForSeoRankedKeywordsPage(data);
  },
  ...createDataForSeoBacklinksMethods({ request: requestLabs }),
  ...researchMethods,
  ...domainMethods,
};
