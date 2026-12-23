import { normalizeDomain } from "@/lib/domains/normalize";
import { ProviderCallError } from "@/lib/providers/call-error";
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
  dataForSeoLabsLocationParams,
  envelopeMessage,
  envelopeOk,
  extractDataForSeoBalance,
  requestAuthenticatedEnvelope,
  requestEnvelope,
  requireDataForSeoLogin,
} from "./dataforseo-client";
import { createDataForSeoDomainMethods } from "./dataforseo-domain";
import { DataForSeoUnsupportedLocationError, withProviderErrorCode } from "./dataforseo-errors";
import { createDataForSeoLabsClient } from "./dataforseo-labs-client";
import { requestOrganicLive, resolveOrganicRedirects } from "./dataforseo-organic-live";
import {
  dataForSeoOrganicCandidates,
  dataForSeoOrganicDecision,
  dataForSeoRankedKeywordsPage,
  dataForSeoRawPayload,
  dataForSeoResponseCostCents,
} from "./dataforseo-payload";
import { dataForSeoRankRequest, dataForSeoRankTask } from "./dataforseo-rank-request";
import { createDataForSeoResearchMethods } from "./dataforseo-research";
import { createDataForSeoWeakSpotMethods } from "./dataforseo-weak-spots";
import { dataForSeoObservationRun } from "./observation-extract-dataforseo";
import { resolveDataForSeoCoverageDecision } from "./organic-coverage";
import { dataForSeoSentScope } from "./web-local-proof";

const USER_DATA_URL = "https://api.dataforseo.com/v3/appendix/user_data";
const RANKED_KEYWORDS_URL =
  "https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live";
const LABS_STATUS_URL = "https://api.dataforseo.com/v3/dataforseo_labs/status";

export { DataForSeoUnsupportedLocationError } from "./dataforseo-errors";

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
  const { data, items, partial, task } = await requestOrganicLive(input, payload, native);
  const sourceDecision = dataForSeoOrganicDecision(items, input.domain, payload.depth);
  const resolution = await resolveOrganicRedirects(items, credentials, {
    deadlineAtMs: input.deadlineAtMs,
    isDecided: (candidates) =>
      dataForSeoOrganicDecision(candidates, input.domain, payload.depth).outcome !==
      "indeterminate",
    preview: input.allowIncompleteResults,
    signal: input.signal,
  });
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
      ...(input.organicOnly ? { item_types: ["organic"] } : {}),
      ...(input.tag ? { tag: input.tag } : {}),
      target: domain,
    });
    return dataForSeoRankedKeywordsPage(data);
  },
  ...createDataForSeoWeakSpotMethods({ request: requestLabs }),
  ...createDataForSeoBacklinksMethods({ request: requestLabs }),
  ...researchMethods,
  ...domainMethods,
};
