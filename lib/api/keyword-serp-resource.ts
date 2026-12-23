import {
  DEFAULT_WEAK_SPOT_THRESHOLD,
  type KeywordSerpStrength,
  weakSpotSummary,
} from "@/lib/keyword-research/weak-spots";

export function serpStrengthResource(strength: KeywordSerpStrength | null | undefined) {
  if (!strength) return null;
  return {
    checked_at: strength.checkedAt,
    results: strength.results.map((result) => ({
      domain: result.domain,
      domain_rank: result.domainRank,
      own: result.own,
      position: result.position,
      title: result.title,
      url: result.url,
    })),
  };
}

export function weakSpotsResource(strength: KeywordSerpStrength | null | undefined) {
  const summary = weakSpotSummary(strength, DEFAULT_WEAK_SPOT_THRESHOLD);
  return summary
    ? {
        count: summary.count,
        first_position: summary.firstPosition,
        threshold: DEFAULT_WEAK_SPOT_THRESHOLD,
        unknown_count: summary.unknownCount,
      }
    : null;
}
