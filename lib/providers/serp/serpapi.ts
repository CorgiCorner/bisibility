import { redactProviderResponse } from "@/lib/providers/provider-response";
import type {
  ProviderCredentials,
  ProviderTestResult,
  SerpProvider,
  SerpRankInput,
  SerpRankResult,
} from "@/lib/providers/types";
import { resolveSerpStopOnMatch, type SerpDepth } from "@/lib/serp/constants";
import { remainingBudgetMs } from "./execution-budget";
import { serpApiObservationRun } from "./observation-extract-serpapi";
import { resolveSerpApiCoverageDecision } from "./organic-coverage";
import {
  decideOrganicResult,
  inspectOrganicCandidates,
  type OrganicResultCandidate,
} from "./organic-result-decision";
import { completeSerpApiOverview } from "./serpapi-overview";
import { serpApiPageCoverage } from "./serpapi-page-coverage";
import { rawPayload, type SerpApiResponse } from "./serpapi-payload";
import {
  buildSearchUrl,
  isProviderAdmissionRefusal,
  requestJson,
  requireApiKey,
  SERP_API_SEARCH_TIMEOUT_MS,
  SerpApiError,
  serpApiGoogleParams,
} from "./serpapi-request";
import { serpApiUsageReceipt } from "./usage-receipts";
import type { SentWebPage } from "./web-local-proof";

const ACCOUNT_URL = "https://serpapi.com/account.json";
const GOOGLE_ORGANIC_PAGE_SIZE = 10;

function nonnegativeFinite(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function finiteSum(left: number, right: number) {
  const sum = left + right;
  return Number.isFinite(sum) && sum >= 0 ? sum : undefined;
}

function searchPageStarts(depth: SerpDepth) {
  return Array.from(
    { length: Math.ceil(depth / GOOGLE_ORGANIC_PAGE_SIZE) },
    (_, index) => index * GOOGLE_ORGANIC_PAGE_SIZE,
  );
}

async function fetchGoogleOrganicResults(input: SerpRankInput, apiKey: string) {
  const credentials = input.credentials ?? {};
  const { depth, ...googleParams } = serpApiGoogleParams({
    depth: input.depth,
    location: input.location,
  });
  if (input.fetchAiOverview && depth !== 10)
    throw new Error("Overview lookup requires a quoted single search page.");
  const pages: SerpApiResponse[] = [];
  const nativePages: SerpApiResponse[] = [];
  const sentPages: SentWebPage[] = [];
  const candidates: OrganicResultCandidate[] = [];
  const pageStarts = searchPageStarts(depth);
  const stopOnMatch = resolveSerpStopOnMatch(input.stopOnMatch);
  const acceptPage = serpApiPageCoverage();
  let coveredPrefix = 0;
  let uniqueCount = 0;
  let hasRankGap = false;
  let emptyWithNext = false;
  let missingLaterOrganic = false;
  let stoppedOnMatch = false;
  let reachedEnd = false;
  let billingUnits: number | null = 0;

  const fetchPage = async (start: number): Promise<boolean> => {
    const sentPage: SentWebPage = {
      engine: "google",
      start,
      wireLocation: googleParams.location,
      scope: {
        location: input.location.primaryGeoName,
        language: googleParams.hl,
        device: input.device,
      },
    };
    let data = await requestJson(
      buildSearchUrl(input, apiKey, googleParams, start),
      credentials,
      remainingBudgetMs(input.deadlineAtMs, SERP_API_SEARCH_TIMEOUT_MS),
      undefined,
      input.signal,
    );
    const quantity = serpApiUsageReceipt(data, { ok: true }).quantity;
    billingUnits = billingUnits === null || quantity === null ? null : billingUnits + quantity;
    nativePages.push(data);
    if (start === 0 && input.fetchAiOverview) {
      const followup = await completeSerpApiOverview(data, credentials, apiKey);
      if (followup) {
        nativePages.push(followup.native);
        billingUnits =
          billingUnits === null || followup.quantity === null
            ? null
            : billingUnits + followup.quantity;
        if (followup.overview)
          data = { ...data, ai_overview: followup.overview } as SerpApiResponse;
      }
    }
    const pageResults = data.organic_results;

    if (!Array.isArray(pageResults)) {
      if (start > 0) {
        missingLaterOrganic = true;
        return false;
      }
      throw new SerpApiError("SerpApi response did not include organic results.");
    }

    const accepted = acceptPage(data, start, pageResults);
    coveredPrefix = accepted.coveredPrefix;
    hasRankGap = accepted.hasRankGap;
    uniqueCount = accepted.uniqueCount;
    pages.push(data);
    sentPages.push(sentPage);
    candidates.push(...accepted.candidates);
    reachedEnd = !(
      data.serpapi_pagination?.next ||
      data.serpapi_pagination?.next_link ||
      data.pagination?.next
    );
    if (pageResults.length === 0 && !reachedEnd) emptyWithNext = true;

    const decision = decideOrganicResult({ candidates, depth, domain: input.domain });
    if (stopOnMatch && decision.outcome === "match") {
      stoppedOnMatch = true;
      return false;
    }

    return !reachedEnd;
  };

  for (const start of pageStarts) {
    if (!(await fetchPage(start))) break;
  }

  const decisionBeforeTopUp = decideOrganicResult({ candidates, depth, domain: input.domain });
  const verifiedBeforeTopUp = Math.min(coveredPrefix, uniqueCount);
  const shouldTopUp =
    depth <= 50 &&
    input.allowTopUpPage !== false &&
    !stoppedOnMatch &&
    !reachedEnd &&
    !hasRankGap &&
    !emptyWithNext &&
    !missingLaterOrganic &&
    decisionBeforeTopUp.outcome === "no_match" &&
    decisionBeforeTopUp.anomalies.length === 0 &&
    verifiedBeforeTopUp < depth;
  if (shouldTopUp) {
    try {
      await fetchPage(depth);
    } catch (error) {
      if (!isProviderAdmissionRefusal(error)) throw error;
    }
  }

  return {
    billingUnits,
    nativePages,
    candidates,
    coveredPrefix,
    hasRankGap,
    emptyWithNext,
    uniqueCount,
    depth,
    pages,
    reachedEnd,
    sentPages,
    stoppedOnMatch,
  };
}

export const serpApiProvider: SerpProvider = {
  payment: {
    unit: {
      kind: "provider_native",
      providerId: "serpapi",
      key: "searches",
      singular: "search",
      plural: "searches",
    },
    basis: "provider_quantity",
    estimateQuantity: (feature, itemCount) =>
      feature === "rank_check" && Number.isSafeInteger(itemCount) && itemCount >= 0
        ? String(itemCount)
        : null,
  },
  id: "serpapi",
  label: "SerpApi",

  async testConnection(creds: ProviderCredentials): Promise<ProviderTestResult> {
    try {
      const apiKey = requireApiKey(creds);
      const data = await requestJson(`${ACCOUNT_URL}?api_key=${encodeURIComponent(apiKey)}`, creds);
      const usesTotalBalance = nonnegativeFinite(data.total_searches_left) !== undefined;
      const balance = usesTotalBalance
        ? nonnegativeFinite(data.total_searches_left)
        : nonnegativeFinite(data.plan_searches_left);
      const monthlyCapacity = nonnegativeFinite(data.searches_per_month);
      const extraCredits = nonnegativeFinite(data.extra_credits);
      const validExtraCredits = data.extra_credits === undefined || extraCredits !== undefined;
      const availabilityTotal =
        usesTotalBalance && monthlyCapacity !== undefined && validExtraCredits
          ? finiteSum(monthlyCapacity, extraCredits ?? 0)
          : undefined;

      return {
        ok: true,
        message: "Connected.",
        ...(balance === undefined ? {} : { balance }),
        ...(availabilityTotal === undefined ? {} : { availabilityTotal }),
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : "SerpApi connection test failed.",
      };
    }
  },

  async fetchRank(input: SerpRankInput): Promise<SerpRankResult> {
    const capturedAt = new Date().toISOString();
    const credentials = input.credentials ?? {};
    const {
      billingUnits,
      nativePages,
      candidates,
      coveredPrefix,
      hasRankGap,
      emptyWithNext,
      uniqueCount,
      depth,
      pages,
      reachedEnd,
      sentPages,
      stoppedOnMatch,
    } = await fetchGoogleOrganicResults(input, requireApiKey(credentials));
    const candidate = decideOrganicResult({ candidates, depth, domain: input.domain });
    const verifiedPrefix = Math.min(coveredPrefix, uniqueCount);
    const complete =
      candidate.outcome !== "indeterminate" && (reachedEnd || verifiedPrefix >= depth);
    const { completeThrough, decision } = resolveSerpApiCoverageDecision({
      allowIncompleteResults: input.allowIncompleteResults,
      candidate,
      candidates,
      complete,
      coveredPrefix,
      depth,
      emptyWithNext,
      hasRankGap,
      verifiedPrefix,
    });

    const stopOnMatch = resolveSerpStopOnMatch(input.stopOnMatch);
    const checkedAt = new Date();
    return {
      billingUnits,
      ...(input.captureProviderResponse
        ? { providerResponse: redactProviderResponse(nativePages) }
        : {}),
      position: decision.position,
      rankingUrl: decision.rankingUrl,
      costCents: 0,
      checkedAt,
      raw: {
        ...rawPayload(pages, decision),
        provider_response: redactProviderResponse(nativePages),
        ...(decision.outcome === "indeterminate"
          ? { organic_results: inspectOrganicCandidates(candidates) }
          : {}),
        snapshotContinuation: {
          version: 1,
          capturedAt,
          keyword: input.keyword,
          domain: input.domain,
          device: input.device,
          location: input.location,
          nextStart: pages.length * GOOGLE_ORGANIC_PAGE_SIZE,
          ended: reachedEnd,
          organicReturned: candidates.length,
        },
      },
      observation: serpApiObservationRun({
        completeness: stoppedOnMatch
          ? "truncated_by_stop_on_match"
          : complete
            ? "complete"
            : "unknown",
        ...(completeThrough !== undefined ? { completeThrough } : {}),
        configuredScope: {
          device: input.device,
          language: input.location.hl,
          location: input.location.primaryGeoName,
        },
        effectiveScope: null,
        executedAt: checkedAt,
        pages,
        sentPages,
        requestPolicy: { depth, findTargetsIn: null, forcedAiOverview: false, stopOnMatch },
      }),
    };
  },
};
