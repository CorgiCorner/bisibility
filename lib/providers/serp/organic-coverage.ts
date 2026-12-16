import { isGoogleRedirectUrl } from "./google-redirect";
import { OrganicCoverageError } from "./organic-coverage-error";
import type { OrganicResultCandidate, OrganicResultDecision } from "./organic-result-decision";
import { requireDeterminateOrganicResult } from "./payload-contract-error";
import { requireSerpApiOrganicDecision } from "./serpapi-payload";
import { UnresolvedRedirectError } from "./unresolved-redirect-error";

const REPEATED_PAGE_OVERLAP_RATIO = 0.8;

/** Detect stuck pagination where at least 80% of a page (>=2 links) repeats earlier URLs. */
export function isRepeatedOrganicPage(
  seenLinks: ReadonlySet<string>,
  pageLinks: readonly string[],
): boolean {
  if (pageLinks.length < 2) return false;
  let overlap = 0;
  for (const link of pageLinks) {
    if (seenLinks.has(link)) overlap += 1;
  }
  return overlap / pageLinks.length >= REPEATED_PAGE_OVERLAP_RATIO;
}

/** Count the contiguous verified organic prefix starting at rank 1. */
export function verifiedContiguousOrganicPrefix(
  organicResults: readonly { rank: number }[],
): number {
  const ranks = new Set(organicResults.map((row) => row.rank));
  let prefix = 0;
  while (ranks.has(prefix + 1)) prefix += 1;
  return prefix;
}

function redirectRank(candidate: OrganicResultCandidate | undefined): number | null {
  if (!candidate || !isGoogleRedirectUrl(candidate.url)) return null;
  if (
    typeof candidate.rank !== "number" ||
    !Number.isSafeInteger(candidate.rank) ||
    candidate.rank < 1
  ) {
    return null;
  }
  return candidate.rank;
}

/** Evaluate whether non-matching/redirect-indeterminate coverage proves a truthful prefix >= 1. */
export function evaluatePartialOrganicCoverage(input: {
  candidates: readonly OrganicResultCandidate[];
  decision: OrganicResultDecision;
  depth: number;
  verifiedPrefix: number;
}): { completeThrough: number } | null {
  if (input.decision.outcome === "match") return null;

  if (input.decision.outcome === "no_match") {
    if (
      input.decision.anomalies.length === 0 &&
      input.verifiedPrefix >= 1 &&
      input.verifiedPrefix < input.depth
    ) {
      return { completeThrough: input.verifiedPrefix };
    }
    return null;
  }

  if (input.decision.anomalies.length === 0) return null;
  let firstUnresolvedRank = Number.POSITIVE_INFINITY;
  for (const anomaly of input.decision.anomalies) {
    if (anomaly.code !== "organic_result_unclassifiable") return null;
    const rank = redirectRank(input.candidates[anomaly.index]);
    if (rank === null) return null;
    if (rank <= input.depth) {
      firstUnresolvedRank = Math.min(firstUnresolvedRank, rank);
    }
  }
  if (!Number.isFinite(firstUnresolvedRank)) return null;
  const completeThrough = Math.min(input.verifiedPrefix, firstUnresolvedRank - 1);
  return completeThrough >= 1 ? { completeThrough } : null;
}

export function dataForSeoPartialCoverage(input: {
  candidates: readonly OrganicResultCandidate[];
  decision: OrganicResultDecision;
  depth: number;
  hasUnresolvedRedirects: boolean;
}) {
  if (!input.hasUnresolvedRedirects || input.decision.outcome !== "indeterminate") return null;
  return evaluatePartialOrganicCoverage({
    candidates: input.candidates,
    decision: input.decision,
    depth: input.depth,
    verifiedPrefix: verifiedContiguousOrganicPrefix(input.decision.organicResults),
  });
}

export function resolveSerpApiCoverageDecision(input: {
  allowIncompleteResults?: boolean;
  candidate: OrganicResultDecision;
  candidates: readonly OrganicResultCandidate[];
  complete: boolean;
  coveredPrefix: number;
  depth: number;
  emptyWithNext: boolean;
  hasRankGap: boolean;
  verifiedPrefix: number;
}): { decision: OrganicResultDecision; completeThrough?: number } {
  if (input.allowIncompleteResults) return { decision: input.candidate };
  if (input.complete) return { decision: requireSerpApiOrganicDecision(input.candidate) };
  if (input.candidate.outcome === "indeterminate") {
    const partial =
      input.hasRankGap || input.emptyWithNext
        ? null
        : evaluatePartialOrganicCoverage({
            candidates: input.candidates,
            decision: input.candidate,
            depth: input.depth,
            verifiedPrefix: input.verifiedPrefix,
          });
    if (partial) {
      return {
        completeThrough: partial.completeThrough,
        decision: {
          anomalies: input.candidate.anomalies,
          organicResults: input.candidate.organicResults,
          outcome: "indeterminate",
          position: null,
          rankingUrl: null,
          unestablishedDestination: false,
        },
      };
    }
    return { decision: requireSerpApiOrganicDecision(input.candidate) };
  }
  if (input.candidate.outcome === "match" && input.candidate.position <= input.coveredPrefix) {
    return { decision: requireSerpApiOrganicDecision(input.candidate) };
  }
  if (!input.hasRankGap && !input.emptyWithNext && input.candidate.outcome !== "match") {
    const partial = evaluatePartialOrganicCoverage({
      candidates: input.candidates,
      decision: input.candidate,
      depth: input.depth,
      verifiedPrefix: input.verifiedPrefix,
    });
    if (partial) {
      return {
        completeThrough: partial.completeThrough,
        decision: {
          anomalies: input.candidate.anomalies,
          organicResults: input.candidate.organicResults,
          outcome: "indeterminate",
          position: null,
          rankingUrl: null,
          unestablishedDestination: false,
        },
      };
    }
  }
  throw new OrganicCoverageError(
    `${input.coveredPrefix}/${input.depth} continuous organic ranks within the admitted page budget`,
  );
}

export function resolveDataForSeoCoverageDecision(input: {
  allowIncompleteResults?: boolean;
  candidateDecision: OrganicResultDecision;
  candidates: readonly OrganicResultCandidate[];
  costCents: number | null;
  depth: number;
  hasUnresolvedRedirects: boolean;
}) {
  const partialCoverage = !input.allowIncompleteResults
    ? dataForSeoPartialCoverage({
        candidates: input.candidates,
        decision: input.candidateDecision,
        depth: input.depth,
        hasUnresolvedRedirects: input.hasUnresolvedRedirects,
      })
    : null;
  if (
    !input.allowIncompleteResults &&
    !partialCoverage &&
    input.candidateDecision.outcome === "indeterminate" &&
    input.hasUnresolvedRedirects
  ) {
    throw new UnresolvedRedirectError(input.costCents);
  }
  const decision =
    input.allowIncompleteResults || partialCoverage
      ? input.candidateDecision
      : requireDeterminateOrganicResult("DataForSEO", input.candidateDecision);
  return { decision, partialCoverage };
}
