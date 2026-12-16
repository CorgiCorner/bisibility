import {
  BudgetExhaustedError,
  ProviderAllocationExhaustedError,
} from "@/lib/metering/admission-errors";
import { WeeklyRequestCapError } from "@/lib/operations/weekly-request-error";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderCostLimitError } from "@/lib/providers/cost-limit";
import { DeploymentAdmissionExhaustedError } from "@/lib/providers/execution-extension-errors";
import type { ProviderCredentials } from "@/lib/providers/types";
import { ProviderUsagePersistenceError, readObservedResponse } from "@/lib/providers/usage";
import { resolveSerpDepth } from "@/lib/serp/constants";
import type { SerpRankLocation } from "@/lib/serp/location";
import { researchScopeForLocation } from "@/lib/serp/research-capability";
import { dispatchPricedRequest } from "@usagekit/providers";
import {
  DataForSeoAccountVerificationError,
  DataForSeoError,
  redactedMessage,
} from "./dataforseo-errors";
import { type DataForSeoResponse, dataForSeoResponseCostCents } from "./dataforseo-payload";
import { createTimedAbortSignal } from "./execution-budget";
import { dataForSeoUsageReceipt } from "./usage-receipts";

export const DATA_FOR_SEO_OK_STATUS = 20000;

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_RETRIES = 1;
const RETRY_BASE_MS = 200;

export function requireDataForSeoLogin(creds: ProviderCredentials) {
  if (!creds.login || !creds.password) {
    throw new ProviderAuthError(
      "dataforseo",
      "DataForSEO requires login and password credentials. Reconnect the account.",
    );
  }

  const userInfo = `${creds.login}:${creds.password}`;
  return `Basic ${Buffer.from(userInfo).toString("base64")}`;
}

// Numeric location_code is stable/unambiguous, so prefer it; location_name is the
// documented fallback. language_code comes from the pre-resolved hl handle (design §2.3).
export function dataForSeoGoogleParams(input: { depth?: number; location: SerpRankLocation }) {
  const { location } = input;
  const geo =
    location.primaryGeoCode !== null
      ? { location_code: location.primaryGeoCode }
      : { location_name: location.primaryGeoName };
  return {
    depth: resolveSerpDepth(input.depth),
    language_code: location.hl,
    ...geo,
  };
}

export function dataForSeoLabsLocationParams(location: SerpRankLocation) {
  const { depth: _depth, ...params } = dataForSeoGoogleParams({
    location: researchScopeForLocation(location),
  });
  return params;
}

function safeStatusMessage(data: DataForSeoResponse | null, fallback: string) {
  return typeof data?.status_message === "string" && data.status_message.trim()
    ? data.status_message
    : fallback;
}

function readResponse(
  response: Response,
  data: DataForSeoResponse | null,
  creds: ProviderCredentials,
) {
  if (
    (response.ok || response.status === 403) &&
    (data?.status_code === 40104 || data?.tasks?.some((task) => task.status_code === 40104))
  ) {
    throw new DataForSeoAccountVerificationError(dataForSeoUsageReceipt(data, response).costCents);
  }
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const message = safeStatusMessage(
      data,
      `DataForSEO request failed with HTTP ${response.status}.`,
    );

    throw new DataForSeoError(
      redactedMessage(message, creds),
      retryable,
      response.status,
      data ? dataForSeoResponseCostCents(data) : null,
    );
  }

  return data ?? {};
}

function retryableStatusCode(statusCode: number | undefined) {
  return typeof statusCode === "number" && statusCode >= 50000;
}

export function envelopeRetryable(data: DataForSeoResponse) {
  return (
    retryableStatusCode(data.status_code) ||
    (data.tasks?.some((task) => retryableStatusCode(task.status_code)) ?? false)
  );
}

export function envelopeOk(data: DataForSeoResponse) {
  return (
    data.status_code === DATA_FOR_SEO_OK_STATUS &&
    (data.tasks ?? []).every((task) => task.status_code === DATA_FOR_SEO_OK_STATUS)
  );
}

function nonblankMessage(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function dataForSeoTaskFailureMessage(data: DataForSeoResponse) {
  return data.tasks
    ?.filter((task) => task.status_code !== DATA_FOR_SEO_OK_STATUS)
    .map((task) => nonblankMessage(task.status_message))
    .find((message) => message !== undefined);
}

export function envelopeMessage(data: DataForSeoResponse) {
  return (
    dataForSeoTaskFailureMessage(data) ??
    nonblankMessage(data.status_message) ??
    "DataForSEO SERP request failed."
  );
}

export function dataForSeoBillingStatusCode(data: DataForSeoResponse) {
  const billingCodes = new Set([40200, 40210]);
  return (
    data.tasks?.find((task) => billingCodes.has(task.status_code ?? 0))?.status_code ??
    (billingCodes.has(data.status_code ?? 0) ? data.status_code : undefined)
  );
}

function retryDelay(attempt: number) {
  return RETRY_BASE_MS * 2 ** attempt;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
  parentSignal?: AbortSignal,
) {
  const { signal, cleanup } = createTimedAbortSignal(timeoutMs, parentSignal);

  try {
    return await fetch(url, { ...init, signal });
  } finally {
    cleanup();
  }
}

function providerError(error: unknown, creds: ProviderCredentials) {
  if (error instanceof DataForSeoError) return error;
  const timedOut = error instanceof Error && error.name === "AbortError";
  return new DataForSeoError(
    redactedMessage(
      timedOut ? "DataForSEO request timed out." : "DataForSEO request failed.",
      creds,
    ),
    error instanceof TypeError,
  );
}

export async function requestEnvelope(
  url: string,
  init: RequestInit,
  creds: ProviderCredentials,
  timeoutMs?: number,
  signal?: AbortSignal,
) {
  let lastError: DataForSeoError | null = null;
  let timeoutRetries = 0;
  if (init.method === "POST" && creds.usageObserver?.prepare) requireDataForSeoLogin(creds);
  const dispatchCredentials = { secret: `${creds.login}:${creds.password}` };
  const pricingHeaders = new Headers(init.headers);
  pricingHeaders.delete("authorization");

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const observed = await readObservedResponse<DataForSeoResponse>({
        captureResponse: creds.captureResponse,
        observer: init.method === "POST" ? creds.usageObserver : undefined,
        requireMeasuredUsage: init.method === "POST",
        request: () => fetchWithTimeout(url, init, timeoutMs, signal),
        ...(init.method === "POST"
          ? {
              providerRequest: {
                method: "POST",
                url,
                headers: Object.fromEntries(pricingHeaders),
                body: init.body,
              },
              dispatch: (request: Parameters<typeof dispatchPricedRequest>[0]) => {
                const { signal: timedSignal, cleanup } = createTimedAbortSignal(
                  timeoutMs ?? REQUEST_TIMEOUT_MS,
                  signal,
                );
                return dispatchPricedRequest(
                  request,
                  fetch,
                  timedSignal,
                  dispatchCredentials,
                ).finally(cleanup);
              },
            }
          : {}),
        measure: dataForSeoUsageReceipt,
      });
      const data = readResponse(observed.response, observed.data, creds);

      if (envelopeRetryable(data) && attempt < MAX_ATTEMPTS - 1) {
        await wait(retryDelay(attempt));
        continue;
      }

      return data;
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
      // Timeouts (AbortError) are retried at most once so the fallback chain keeps headroom.
      const timedOut = error instanceof Error && error.name === "AbortError";
      lastError = providerError(error, creds);
      const canRetry =
        !signal?.aborted &&
        (timedOut ? timeoutRetries++ < MAX_TIMEOUT_RETRIES : lastError.retryable);
      if (!canRetry || attempt === MAX_ATTEMPTS - 1) {
        throw lastError;
      }
      await wait(retryDelay(attempt));
    }
  }

  throw lastError ?? new DataForSeoError("DataForSEO request failed.");
}

export async function requestAuthenticatedEnvelope(
  url: string,
  credentials: ProviderCredentials,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", requireDataForSeoLogin(credentials));
  try {
    return await requestEnvelope(url, { ...init, headers }, credentials);
  } catch (error) {
    if (error instanceof ProviderAuthError) throw error;
    if (
      error instanceof DataForSeoError &&
      (error.httpStatus === 401 || error.httpStatus === 403)
    ) {
      throw new ProviderAuthError("dataforseo");
    }
    throw error;
  }
}

export function extractDataForSeoBalance(data: unknown) {
  const tasks = (data as { tasks?: Array<{ result?: unknown[] }> }).tasks ?? [];
  const firstResult = tasks[0]?.result?.[0] as Record<string, unknown> | undefined;
  const money = firstResult?.money as Record<string, unknown> | undefined;
  const balance =
    firstResult?.balance ?? money?.balance ?? (data as Record<string, unknown>).balance;

  return typeof balance === "number" ? balance : undefined;
}
