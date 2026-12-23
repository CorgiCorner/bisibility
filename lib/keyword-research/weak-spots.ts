import type {
  ActionPaymentOption,
  ActionPaymentQuote,
  ActionPaymentReceipt,
} from "@/lib/action-payment/contract";
import type { ProviderLookupFailure } from "@/lib/provider-lookups/paid-call";

/** DataForSEO domain rank runs from 0 (no known links) to 1000. */
export const WEAK_SPOT_THRESHOLDS = [100, 150, 200] as const;
export const DEFAULT_WEAK_SPOT_THRESHOLD = 100;
export const WEAK_SPOT_TOPS = [3, 5, 10] as const;
export const WEAK_SPOT_RESULT_COUNT = 10;
export const WEAK_SPOT_MAX_KEYWORDS = 100;

export type WeakSpotThreshold = (typeof WEAK_SPOT_THRESHOLDS)[number];
export type WeakSpotTop = (typeof WEAK_SPOT_TOPS)[number];

export type KeywordSerpResult = {
  /** Null when Google returned a redirect that could not be resolved. */
  domain: string | null;
  /** Null means the rank is unknown. Unknown is never weak. Zero means no known links. */
  domainRank: number | null;
  /** The project's own site. It is shown, but it never counts as a weak spot. */
  own: boolean;
  position: number;
  title: string | null;
  url: string | null;
};

export type KeywordSerpStrength = {
  checkedAt: string;
  /** Some ranks were never answered, so the next check only has to buy those. */
  ranksMissing?: true;
  results: KeywordSerpResult[];
};

export type KeywordWeakSpotsRow = {
  keyword: string;
  /** Null when this keyword could not be checked. It was not stored and can be retried. */
  serpStrength: KeywordSerpStrength | null;
};

export type KeywordWeakSpotsEstimate = {
  cachedCount: number;
  checkCount: number;
  costCents: number;
  estimate: true;
  ok: true;
  payment?: ActionPaymentQuote;
  paymentOptions?: ActionPaymentOption[];
  provider: string;
};

export type WeakSpotsStop = ProviderLookupFailure | { ok: false; reason: "account_restricted" };

export type KeywordWeakSpotsSuccess = {
  cachedCount: number;
  checkedCount: number;
  costCents: number;
  failedCount: number;
  ok: true;
  payment?: ActionPaymentReceipt;
  provider: string;
  rows: KeywordWeakSpotsRow[];
  /** Positions were saved, but domain ranks could not be read, so nothing is marked weak. */
  ranksUnavailable: boolean;
  /** Why the run ended before every keyword was checked. */
  stopped?: WeakSpotsStop;
};

export type KeywordWeakSpotsOutcome =
  KeywordWeakSpotsEstimate | KeywordWeakSpotsSuccess | ProviderLookupFailure;

export function isKeywordWeakSpotsEstimate(
  outcome: KeywordWeakSpotsEstimate | KeywordWeakSpotsSuccess,
): outcome is KeywordWeakSpotsEstimate {
  return "estimate" in outcome && outcome.estimate === true;
}

export function isWeakSpot(result: KeywordSerpResult, threshold: number) {
  return !result.own && result.domainRank !== null && result.domainRank < threshold;
}

export type WeakSpotSummary = {
  count: number;
  /** The best position held by a weak site, or null when there is none. */
  firstPosition: number | null;
  /** Other sites whose rank is unknown, so "no weak spots" is not a complete answer. */
  unknownCount: number;
};

/** Null means the keyword was never checked, which must not be shown as zero weak spots. */
export function weakSpotSummary(
  strength: KeywordSerpStrength | null | undefined,
  threshold: number,
): WeakSpotSummary | null {
  if (!strength) return null;
  const weak = strength.results.filter((result) => isWeakSpot(result, threshold));
  return {
    count: weak.length,
    firstPosition: weak.length ? Math.min(...weak.map((result) => result.position)) : null,
    unknownCount: strength.results.filter((result) => !result.own && result.domainRank === null)
      .length,
  };
}

export function hasWeakSpotInTop(
  strength: KeywordSerpStrength | null | undefined,
  threshold: number,
  top: number,
) {
  const first = weakSpotSummary(strength, threshold)?.firstPosition ?? null;
  return first !== null && first <= top;
}
