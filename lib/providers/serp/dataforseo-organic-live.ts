import { ProviderCallError } from "@/lib/providers/call-error";
import type { ProviderCredentials, SerpRankInput } from "@/lib/providers/types";
import type { ProviderRequest } from "@usagekit/providers";
import {
  DATA_FOR_SEO_OK_STATUS,
  dataForSeoBillingStatusCode,
  envelopeMessage,
  envelopeOk,
  requestEnvelope,
  requireDataForSeoLogin,
} from "./dataforseo-client";
import {
  DataForSeoBillingError,
  DataForSeoError,
  messageWithSentParameters,
  redactedMessage,
  validationFailure,
} from "./dataforseo-errors";
import {
  DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS,
  type DataForSeoResponse,
  dataForSeoResponseCostCents,
} from "./dataforseo-payload";
import type { dataForSeoRankTask } from "./dataforseo-rank-request";
import { dataForSeoRedirectTransport } from "./dataforseo-redirect-transport";
import {
  createTimedAbortSignal,
  dataForSeoLiveTimeoutMs,
  LIVE_REDIRECT_ATTEMPTS,
  LIVE_REDIRECT_BATCH_SIZE,
  remainingBudgetMs,
} from "./execution-budget";
import { isRedirectRow, resolveRedirectRows, unresolvedRows } from "./redirect-resolution";

// Full rank checks run inside Temporal. A conversion usually takes 40-50s server-side and was seen
// to pass 60s when several ran at once, so a request gets twice that before it counts as failed.
const LIVE_REDIRECT_BATCH_TIMEOUT_MS = 120_000;
const PREVIEW_REDIRECT_TIMEOUT_MS = 20_000;
const PREVIEW_REDIRECT_BATCH_TIMEOUT_MS = 15_000;
const LIVE_REDIRECT_CONCURRENCY = 8;

type Payload = ReturnType<typeof dataForSeoRankTask>;

function requestFailure(
  data: DataForSeoResponse,
  payload: Payload,
  credentials: ProviderCredentials,
) {
  const task = data.tasks?.[0];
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
    return new ProviderCallError(message, costCents, "provider_account_restricted");
  }
  if (billingStatusCode !== undefined) return new DataForSeoBillingError(message, costCents);
  const statusCode =
    task?.status_code !== undefined && task.status_code !== DATA_FOR_SEO_OK_STATUS
      ? task.status_code
      : data.status_code !== DATA_FOR_SEO_OK_STATUS
        ? data.status_code
        : undefined;
  return new DataForSeoError(message, false, undefined, costCents, {
    statusCode,
    statusMessage: rawMessage,
  });
}

/** Sends one live organic task and returns its items, or throws the classified provider error. */
export async function requestOrganicLive(
  input: Pick<SerpRankInput, "credentials" | "deadlineAtMs" | "signal">,
  payload: Payload,
  native: ProviderRequest & { body: string },
) {
  const credentials = input.credentials ?? {};
  const data = await requestEnvelope(
    native.url,
    {
      ...native,
      headers: { ...native.headers, Authorization: requireDataForSeoLogin(credentials) },
    },
    credentials,
    remainingBudgetMs(input.deadlineAtMs, dataForSeoLiveTimeoutMs(payload.depth)),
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
    throw requestFailure(data, payload, credentials);
  }
  const items: unknown[] = noSearchResults
    ? []
    : Array.isArray(task.result)
      ? task.result.flatMap((result) => result.items ?? [])
      : [null];
  return { data, items, partial, task };
}

/**
 * Converts Google redirect links among the items. A link that fails stays unresolved.
 *
 * With `isDecided` the links still missing are converted once more while the result is undecided.
 * The paid search answer is kept in `items`, so another attempt never buys it again.
 */
export async function resolveOrganicRedirects(
  items: readonly unknown[],
  credentials: ProviderCredentials,
  options: {
    deadlineAtMs?: number;
    isDecided?: (candidates: readonly unknown[]) => boolean;
    preview?: boolean;
    signal?: AbortSignal;
  },
) {
  if (!items.some(isRedirectRow)) return unresolvedRows(items);
  const attempts = options.isDecided && !options.preview ? LIVE_REDIRECT_ATTEMPTS : 1;
  const timeoutMs = remainingBudgetMs(
    options.deadlineAtMs,
    options.preview ? PREVIEW_REDIRECT_TIMEOUT_MS : LIVE_REDIRECT_BATCH_TIMEOUT_MS * attempts,
  );
  const batchTimeoutMs = Math.min(
    timeoutMs,
    options.preview ? PREVIEW_REDIRECT_BATCH_TIMEOUT_MS : LIVE_REDIRECT_BATCH_TIMEOUT_MS,
  );
  const abort = createTimedAbortSignal(timeoutMs, options.signal);
  try {
    const transport = dataForSeoRedirectTransport(credentials, batchTimeoutMs, abort.signal);
    let resolution = unresolvedRows(items);
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      resolution = await resolveRedirectRows(items, transport, resolution.mappings, {
        batchSize: LIVE_REDIRECT_BATCH_SIZE,
        concurrency: LIVE_REDIRECT_CONCURRENCY,
      });
      if (!resolution.retryable || abort.signal.aborted) break;
      if (options.isDecided?.(resolution.candidates)) break;
    }
    return resolution;
  } finally {
    abort.cleanup();
  }
}
