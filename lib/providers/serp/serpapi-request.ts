import { ActionPaymentError } from "@/lib/action-payment/token";
import {
  BudgetExhaustedError,
  ProviderAllocationExhaustedError,
} from "@/lib/metering/admission-errors";
import { WeeklyRequestCapError } from "@/lib/operations/weekly-request-error";
import { ProviderCallError } from "@/lib/providers/call-error";
import { ProviderCostLimitError } from "@/lib/providers/cost-limit";
import { DeploymentAdmissionExhaustedError } from "@/lib/providers/execution-extension-errors";
import type { ProviderCredentials, SerpRankInput } from "@/lib/providers/types";
import {
  isProviderAdmissionRefusal as isUsageAdmissionRefusal,
  ProviderUsagePersistenceError,
  readObservedResponse,
} from "@/lib/providers/usage";
import { resolveSerpDepth } from "@/lib/serp/constants";
import type { SerpRankLocation } from "@/lib/serp/location";
import type { ProviderRequest } from "@usagekit/providers";
import { dispatchPricedRequest } from "@usagekit/providers";
import { createTimedAbortSignal } from "./execution-budget";
import type { SerpApiResponse } from "./serpapi-payload";
import { serpApiUsageReceipt } from "./usage-receipts";

const SEARCH_URL = "https://serpapi.com/search.json";
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 10_000;
// Ten pages fit within the 15-minute activity with 2.5 minutes for persistence.
export const SERP_API_SEARCH_TIMEOUT_MS = 75_000;
const RETRY_BASE_MS = 200;

// SerpApi uses secondaryGeoName plus gl/hl, never mutually exclusive uule/lat/lon.
export function serpApiGoogleParams(input: { depth?: number; location: SerpRankLocation }) {
  return {
    depth: resolveSerpDepth(input.depth),
    gl: input.location.gl,
    hl: input.location.hl,
    location: input.location.secondaryGeoName,
  };
}

/** Strip auth exactly as the priced transport does before retaining a native request. */
export function serpApiRankRequest(input: SerpRankInput): ProviderRequest {
  const { depth: _depth, ...googleParams } = serpApiGoogleParams(input);
  const url = new URL(buildSearchUrl(input, "", googleParams, 0));
  url.searchParams.delete("api_key");
  return { method: "GET", url: url.toString() };
}

/** The short-lived token stays in memory; responses and retained request keys are redacted or hashed. */
export function serpApiOverviewRequest(pageToken: string, apiKey?: string): ProviderRequest {
  if (!pageToken || pageToken.length > 32768) throw new Error("Overview token unavailable.");
  const url = new URL(SEARCH_URL);
  url.searchParams.set("engine", "google_ai_overview");
  url.searchParams.set("page_token", pageToken);
  if (apiKey) url.searchParams.set("api_key", apiKey);
  return { method: "GET", url: url.href };
}

export class SerpApiError extends ProviderCallError {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(
      message,
      null,
      /run out of searches|(?:plan|search|monthly)(?:[ -]search)?[ -]limit|(?:exceeded|reached).*(?:searches|quota)|insufficient (?:funds|credits)|payment required/i.test(
        message,
      )
        ? "provider_billing"
        : "provider_transient",
    );
    if (this.code === "provider_billing") this.retryable = false;
    this.name = "SerpApiError";
  }
}

export function requireApiKey(creds: ProviderCredentials) {
  if (!creds.apiKey) {
    throw new SerpApiError("SerpApi requires an API key credential.");
  }

  return creds.apiKey;
}

function redactedMessage(message: string, creds: ProviderCredentials) {
  const values = [creds.apiKey, creds.login, creds.password]
    .filter((value): value is string => Boolean(value && value.length >= 3))
    .sort((a, b) => b.length - a.length);

  return values.reduce((safe, value) => safe.split(value).join("[redacted]"), message);
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attempt: number) {
  return RETRY_BASE_MS * 2 ** attempt;
}

async function observedAttempt(
  url: string,
  creds: ProviderCredentials,
  timeoutMs: number,
  parentSignal?: AbortSignal,
) {
  const { signal, cleanup } = createTimedAbortSignal(timeoutMs, parentSignal);
  const search = url.startsWith(SEARCH_URL);
  const pricingUrl = new URL(url);
  const dispatchCredentials = { secret: pricingUrl.searchParams.get("api_key") ?? "" };
  pricingUrl.searchParams.delete("api_key");
  try {
    // Keep the deadline armed until the body and its receipt have been consumed.
    const result = await readObservedResponse<SerpApiResponse>({
      captureResponse: creds.captureResponse,
      observer: search ? creds.usageObserver : undefined,
      request: () => fetch(url, { signal }),
      ...(search
        ? {
            providerRequest: { method: "GET", url: pricingUrl.toString() },
            dispatch: (request: Parameters<typeof dispatchPricedRequest>[0]) =>
              dispatchPricedRequest(request, fetch, signal, dispatchCredentials),
          }
        : {}),
      measure: serpApiUsageReceipt,
      requireMeasuredUsage: search,
    });
    if (!search && result.data === null)
      throw new SerpApiError("SerpApi response could not be read.");
    return result;
  } finally {
    cleanup();
  }
}

function safeErrorMessage(data: SerpApiResponse | null, fallback: string) {
  return typeof data?.error === "string" && data.error.trim() ? data.error : fallback;
}

function readResponse(
  response: Response,
  data: SerpApiResponse | null,
  creds: ProviderCredentials,
  canRetry: boolean,
) {
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const message = safeErrorMessage(data, `SerpApi request failed with HTTP ${response.status}.`);

    const error = new SerpApiError(redactedMessage(message, creds), retryable && canRetry);
    if (response.status === 402) throw new SerpApiError("SerpApi payment required.");
    throw error;
  }

  if (data && typeof data.error === "string" && data.error.trim()) {
    const retryable = /rate limit|throttl|temporar|try again/i.test(data.error);
    throw new SerpApiError(redactedMessage(data.error, creds), retryable && canRetry);
  }

  return data ?? {};
}

function providerError(error: unknown, creds: ProviderCredentials) {
  if (error instanceof SerpApiError) {
    return error;
  }

  const message =
    error instanceof Error && error.name === "AbortError"
      ? "SerpApi request timed out."
      : "SerpApi request failed.";

  return new SerpApiError(redactedMessage(message, creds), error instanceof TypeError);
}

export function isProviderAdmissionRefusal(error: unknown): boolean {
  return isUsageAdmissionRefusal(error) || error instanceof ActionPaymentError;
}

export async function requestJson(
  url: string,
  creds: ProviderCredentials,
  timeoutMs = REQUEST_TIMEOUT_MS,
  maxAttempts = MAX_ATTEMPTS,
  signal?: AbortSignal,
): Promise<SerpApiResponse> {
  let lastError: SerpApiError | null = null;
  const deadline = Date.now() + timeoutMs;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw lastError ?? new SerpApiError("SerpApi request timed out.");
      const { response, data } = await observedAttempt(url, creds, remaining, signal);
      return readResponse(
        response,
        data,
        creds,
        !url.startsWith(SEARCH_URL) || serpApiUsageReceipt(data, response).quantity === 0,
      );
    } catch (error) {
      if (
        error instanceof ProviderCostLimitError ||
        error instanceof WeeklyRequestCapError ||
        error instanceof DeploymentAdmissionExhaustedError ||
        error instanceof BudgetExhaustedError ||
        error instanceof ProviderAllocationExhaustedError
      )
        throw error;
      if (error instanceof ProviderUsagePersistenceError) throw error;
      // A transport rejection cannot prove the search was uncharged, even without a journal.
      if (url.startsWith(SEARCH_URL) && !(error instanceof SerpApiError))
        throw new ProviderUsagePersistenceError({ cause: error, phase: "request" });
      lastError = providerError(error, creds);
      if (signal?.aborted || !lastError.retryable || attempt === maxAttempts - 1) {
        throw lastError;
      }
      await wait(retryDelay(attempt));
    }
  }

  throw lastError ?? new SerpApiError("SerpApi request failed.");
}

export function buildSearchUrl(
  input: SerpRankInput,
  apiKey: string,
  googleParams: { gl: string; hl: string; location: string },
  start: number,
) {
  const params = new URLSearchParams({
    api_key: apiKey,
    device: input.device,
    engine: "google",
    ...googleParams,
    q: input.keyword,
    nfpr: "1",
  });
  if (input.fetchAiOverview) params.set("no_cache", "true");
  if (start > 0) {
    params.set("start", String(start));
  }
  return `${SEARCH_URL}?${params.toString()}`;
}
