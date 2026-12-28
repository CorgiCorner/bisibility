import { isFreshOfficialPrice } from "@/lib/ai-research/cost";
import { fetchOfficialModelRates } from "@/lib/ai-research/official-model-rates";
import type { SourceConfiguration } from "@/lib/ai-tracking/contract";

export const TRACKING_PRICE_CHECKED_AT = "2026-10-08T00:00:00Z";
export const TRACKING_PRICE_MAX_AGE_MS = 30 * 86400_000;
export const RESPONSES_BASE_USD = { queued: 0.0002, live: 0.0006 };
export const TRACKING_PRICE_SOURCES = [
  "https://dataforseo.com/pricing/ai-optimization/llm-responses",
  "https://dataforseo.com/pricing/ai-optimization/llm-scraper",
  "https://dataforseo.com/pricing/serp/google-organic-serp-api",
];
export const TRACKING_PRICE_REVIEW_LOG_MESSAGE =
  "AI tracking price bounds are due for review against DataForSEO pricing.";
let trackingPriceReviewLogged = false;
/**
 * The bounds above are maintainer-reviewed constants. An old review date is a reminder for
 * maintainers, never a reason to refuse checks: shipped images (self-host and Cloud) keep
 * running long after any fixed date, so this logs once per process instead of throwing.
 */
export function remindTrackingPriceReview(
  now = Date.now(),
  warn: (message: string, details: Record<string, unknown>) => void = console.warn,
) {
  if (trackingPriceReviewLogged) return;
  const age = now - Date.parse(TRACKING_PRICE_CHECKED_AT);
  if (age <= TRACKING_PRICE_MAX_AGE_MS) return;
  trackingPriceReviewLogged = true;
  warn(TRACKING_PRICE_REVIEW_LOG_MESSAGE, {
    checkedAt: TRACKING_PRICE_CHECKED_AT,
    ageDays: Math.floor(age / 86400_000),
    sources: TRACKING_PRICE_SOURCES,
  });
}
/** Test seam: lets a suite observe the once-per-process reminder again. */
export function resetTrackingPriceReviewReminder() {
  trackingPriceReviewLogged = false;
}
const SEARCH_OPERATOR =
  /(?:allinanchor|allintext|allintitle|allinurl|define|filetype|id|inanchor|info|intext|intitle|inurl|link|site):/i;
/** Google bills an AI Overview query that contains a search operator at five times the base. */
function searchOperatorMultiplier(configuration: SourceConfiguration, prompt: string) {
  return configuration.source === "google_aio" && SEARCH_OPERATOR.test(prompt) ? 5 : 1;
}
/** Upper price of one request in cents; screens that show dollars divide by 100. */
export function trackingPriceBoundCents(configuration: SourceConfiguration, now = Date.now()) {
  remindTrackingPriceReview(now);
  const queued = configuration.endpoint.endsWith("task_post");
  if (configuration.source === "consumer_scrape") return queued ? 0.12 : 0.4;
  if (configuration.source === "google_aio") return queued ? 0.12 : 0.4;
  throw new Error("Responses requires a fresh official token-price forecast.");
}
/** Upper price in cents of one run that sends every prompt to every configuration. */
export function trackingRunBoundCents(
  configurations: readonly SourceConfiguration[],
  prompts: readonly string[],
  now = Date.now(),
) {
  return configurations.reduce((sum, configuration) => {
    const requests = prompts.reduce(
      (count, prompt) => count + searchOperatorMultiplier(configuration, prompt),
      0,
    );
    return sum + trackingPriceBoundCents(configuration, now) * requests;
  }, 0);
}
export async function trackingModelForecast(
  configuration: SourceConfiguration,
  prompt: string,
  deadline: number,
) {
  remindTrackingPriceReview();
  if (configuration.source !== "model_api")
    return trackingPriceBoundCents(configuration) * searchOperatorMultiplier(configuration, prompt);
  if (
    configuration.parameters.cost_policy !== "provider_actual_cost" ||
    configuration.parameters.actual_cost_acknowledgement !== "non_guaranteed_estimate_v1"
  )
    throw new Error(
      "Responses requires versioned consent to actual provider cost without a guaranteed maximum.",
    );
  const advisory = configuration.parameters.estimated_cost_limit_cents;
  if (typeof advisory !== "number" || !Number.isFinite(advisory) || advisory <= 0)
    throw new Error("Responses requires a positive advisory estimate limit.");
  if (configuration.engine !== "chat_gpt" || !configuration.model)
    throw new Error("Fresh official token prices are unavailable for this engine.");
  const rate = (await fetchOfficialModelRates(deadline, [configuration.model])).get(
    configuration.model,
  );
  if (
    !rate ||
    !isFreshOfficialPrice(rate.checkedAt, rate.sourceUrl) ||
    !isFreshOfficialPrice(rate.checkedAt, rate.limitsSourceUrl ?? rate.sourceUrl)
  )
    throw new Error("Fresh official model prices are unavailable.");
  const tokens = Number(configuration.parameters.max_output_tokens);
  if (tokens > rate.maxOutputTokens || (rate.reasoning && tokens < 1024))
    throw new Error("Requested output exceeds current model capability.");
  const queued = configuration.endpoint.endsWith("task_post");
  const forecast =
    (queued ? 0.02 : 0.06) +
    (Buffer.byteLength(prompt, "utf8") * rate.inputUsdPerMillion +
      tokens * rate.outputUsdPerMillion) /
      10_000;
  if (!Number.isFinite(forecast) || forecast > advisory)
    throw new Error("Tracking forecast exceeds the advisory estimate limit.");
  return Math.max(queued ? 1.02 : 0, Math.ceil(forecast * 10_000) / 10_000);
}
