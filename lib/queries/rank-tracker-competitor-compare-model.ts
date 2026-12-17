import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import { hasTrackedPosition } from "@/lib/serp/rank-depth";
import type { KeywordRow } from "./keyword-row-types";

export type RankTrackerCompetitorOption = {
  domain: string;
  label: string | null;
  publicId: string;
};

export type RankTrackerCompetitorRowFact = {
  inMarket: boolean;
  position: number | null;
  url: string | null;
};

export type RankTrackerCompetitorComparison = {
  competitor: RankTrackerCompetitorOption;
  factsByKeywordId: Record<string, RankTrackerCompetitorRowFact>;
};

export type RankTrackerCompareFilter = "all" | "outranks" | "rival_only" | "you_lead";

type QualitySidecar = {
  rankGroupReport?: { metric?: { counts?: { ranked?: number } } } | null;
  rankQuality?: {
    current?: { evidence?: string | null; position?: number | null } | null;
  } | null;
};

function positivePos(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : null;
}

/** Extracts your current qualified rank without creating a component-layer dependency cycle. */
export function yourKeywordPosition(row: KeywordRow): number | null {
  const sidecar = row as KeywordRow & QualitySidecar & MarketGridViewRow;
  if (sidecar.marketGrid?.kind === "parent") {
    const ranked = sidecar.rankGroupReport?.metric?.counts?.ranked;
    if (sidecar.rankGroupReport) {
      return ranked && ranked > 0 ? positivePos(sidecar.marketGrid.aggregate.position) : null;
    }
    return positivePos(sidecar.marketGrid.aggregate.position);
  }
  const current = sidecar.rankQuality?.current;
  if (current) {
    return current.evidence === "positive" ? positivePos(current.position) : null;
  }
  if (!sidecar.rankQuality && hasTrackedPosition(row)) {
    return positivePos(row.position);
  }
  return null;
}

/** Positive means you rank ahead of the rival; negative means the rival ranks ahead of you. */
export function compareGap(yourPos: number | null, rivalPos: number | null): number | null {
  const yours = positivePos(yourPos);
  const theirs = positivePos(rivalPos);
  return yours !== null && theirs !== null ? theirs - yours : null;
}

export function matchesCompareFilter(
  filter: RankTrackerCompareFilter,
  yourPos: number | null,
  fact: RankTrackerCompetitorRowFact | undefined,
): boolean {
  if (filter === "all") return true;
  if (!fact?.inMarket) return false;
  const yours = positivePos(yourPos);
  const theirs = positivePos(fact.position);
  if (filter === "outranks") return theirs !== null && (yours === null || theirs < yours);
  if (filter === "rival_only") return theirs !== null && yours === null;
  return yours !== null && (theirs === null || yours < theirs);
}

export function filterRankTrackerRowsByCompare(
  rows: readonly MarketGridViewRow[],
  filter: RankTrackerCompareFilter,
  comparison: RankTrackerCompetitorComparison | null | undefined,
): MarketGridViewRow[] {
  if (!comparison || filter === "all") return [...rows];
  return rows.flatMap((row) => {
    if (row.subRows?.length) {
      const matchingChildren = row.subRows.filter((child) =>
        matchesCompareFilter(
          filter,
          yourKeywordPosition(child),
          comparison.factsByKeywordId[child.id],
        ),
      );
      if (matchingChildren.length === 0) return [];
      return [{ ...row, subRows: matchingChildren }];
    }
    return matchesCompareFilter(
      filter,
      yourKeywordPosition(row),
      comparison.factsByKeywordId[row.id],
    )
      ? [row]
      : [];
  });
}

export function summarizeCompareRows(
  rows: readonly MarketGridViewRow[],
  comparison: RankTrackerCompetitorComparison,
): { outranks: number; rivalOnly: number; total: number; youLead: number } {
  const leaves = rows.flatMap((row) => (row.subRows?.length ? row.subRows : [row]));
  let outranks = 0;
  let rivalOnly = 0;
  let youLead = 0;
  for (const leaf of leaves) {
    const yourPos = yourKeywordPosition(leaf);
    const fact = comparison.factsByKeywordId[leaf.id];
    if (matchesCompareFilter("outranks", yourPos, fact)) outranks += 1;
    if (matchesCompareFilter("rival_only", yourPos, fact)) rivalOnly += 1;
    if (matchesCompareFilter("you_lead", yourPos, fact)) youLead += 1;
  }
  return { total: leaves.length, outranks, rivalOnly, youLead };
}
