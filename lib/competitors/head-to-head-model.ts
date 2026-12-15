import { positivePosition } from "@/lib/rank-measurements/qualify";
import type {
  CompetitorColumn,
  CompetitorMarketDataState,
  CompetitorMarketSummary,
  CompetitorObservation,
  CompetitorShare,
  HeadToHeadOutcome,
  HeadToHeadRow,
} from "./types";

type CompetitorRankEntry = {
  domain: string;
  rank: number;
};

export function isConfirmedAbsent(
  observation: Pick<CompetitorObservation, "completed" | "quality">,
  ownDomain: string,
  ownRank: number | null,
) {
  const ownQuality = ownDomain ? observation.quality?.[ownDomain] : undefined;
  return ownQuality
    ? ownQuality.evidence === "known_absent" && ownQuality.freshness !== "stale"
    : observation.completed && ownRank === null;
}

export function classifyHeadToHeadRow(
  ownRank: number | null,
  ownConfirmedAbsent: boolean,
  competitorRanks: readonly CompetitorRankEntry[],
  allRivalsConfirmedAbsent = true,
): {
  bestCompetitorDomain: string | null;
  bestCompetitorRank: number | null;
  gap: number | null;
  isQuickWin: boolean;
  outcome: HeadToHeadOutcome;
} {
  let best: CompetitorRankEntry | null = null;
  for (const entry of competitorRanks) {
    if (!best || entry.rank < best.rank) {
      best = entry;
    }
  }
  const bestCompetitorRank = best?.rank ?? null;
  const bestCompetitorDomain = best?.domain ?? null;
  const gap = ownRank !== null && bestCompetitorRank !== null ? bestCompetitorRank - ownRank : null;

  let outcome: HeadToHeadOutcome;
  if (ownRank !== null && bestCompetitorRank !== null) {
    if (ownRank < bestCompetitorRank) outcome = "winning";
    else if (ownRank === bestCompetitorRank) outcome = "tying";
    else outcome = "losing";
  } else if (ownRank === null && ownConfirmedAbsent && bestCompetitorRank !== null) {
    outcome = "missing";
  } else if (ownRank !== null && allRivalsConfirmedAbsent) {
    outcome = "only_you";
  } else {
    outcome = "unranked";
  }

  const isQuickWin =
    ownRank !== null &&
    ownRank >= 4 &&
    ownRank <= 20 &&
    bestCompetitorRank !== null &&
    bestCompetitorRank <= 3;

  return {
    bestCompetitorDomain,
    bestCompetitorRank,
    gap,
    isQuickWin,
    outcome,
  };
}

export type DomainBenchmark = {
  aheadOfYouCount: number;
  avgPosition: number | null;
  behindYouCount: number;
  rankedKeywords: number;
  sharedWithYouCount: number;
  top10Count: number;
  top3Count: number;
};

export function computeShareBenchmarks(
  observations: readonly CompetitorObservation[],
  columns: readonly CompetitorColumn[],
): Map<string, DomainBenchmark> {
  const ownDomain = columns[0]?.domain ?? "";
  const map = new Map<string, DomainBenchmark>();

  for (const column of columns) {
    let rankSum = 0;
    let rankedKeywords = 0;
    let sharedWithYouCount = 0;
    let top3Count = 0;
    let top10Count = 0;
    let aheadOfYouCount = 0;
    let behindYouCount = 0;

    for (const observation of observations) {
      const rank = positivePosition(observation.ranks[column.domain]);
      const ownRank = ownDomain ? positivePosition(observation.ranks[ownDomain]) : null;
      const ownAbsent = ownDomain ? isConfirmedAbsent(observation, ownDomain, ownRank) : false;

      if (rank !== null) {
        rankSum += rank;
        rankedKeywords += 1;
        if (rank <= 3) top3Count += 1;
        if (rank <= 10) top10Count += 1;

        if (column.kind === "Managed" && ownDomain) {
          if (ownRank !== null) {
            sharedWithYouCount += 1;
            if (rank < ownRank) aheadOfYouCount += 1;
            else if (ownRank < rank) behindYouCount += 1;
          } else if (ownAbsent) {
            aheadOfYouCount += 1;
          }
        }
      }
    }

    map.set(column.domain, {
      aheadOfYouCount,
      avgPosition: rankedKeywords > 0 ? Math.round((rankSum / rankedKeywords) * 10) / 10 : null,
      behindYouCount,
      rankedKeywords,
      sharedWithYouCount,
      top10Count,
      top3Count,
    });
  }

  return map;
}

export function computeMarketSummary(
  shares: readonly CompetitorShare[],
  rows: readonly HeadToHeadRow[],
  dataState: CompetitorMarketDataState,
): CompetitorMarketSummary {
  const youIndex = shares.findIndex((share) => share.kind === "You");
  const you = youIndex >= 0 ? shares[youIndex] : undefined;
  const rivals = shares.filter((share) => share.kind === "Managed");
  const rankedOrder =
    dataState === "ranked"
      ? [...shares].sort((a, b) => (b.shareOfVoice ?? -1) - (a.shareOfVoice ?? -1))
      : [];
  const yourRankInSet =
    dataState === "ranked" && you
      ? rankedOrder.findIndex((item) => item.domain === you.domain) + 1
      : null;

  const topRivalShare =
    rivals
      .slice()
      .sort(
        (a, b) =>
          (b.shareOfVoice ?? -1) - (a.shareOfVoice ?? -1) || b.sharedKeywords - a.sharedKeywords,
      )[0] ?? null;

  const rivalAvgs = rivals
    .map((rival) => rival.avgPosition)
    .filter((value): value is number => value !== null && value !== undefined);
  const bestRivalAvgPosition = rivalAvgs.length > 0 ? Math.min(...rivalAvgs) : null;

  let sharedWithYouCount = 0;
  let winningCount = 0;
  let tyingCount = 0;
  let losingCount = 0;
  let missingCount = 0;
  let quickWinCount = 0;
  let onlyYouCount = 0;

  for (const row of rows) {
    const ownRank = row.ownRank ?? null;
    if (
      ownRank !== null &&
      row.bestCompetitorRank !== null &&
      row.bestCompetitorRank !== undefined
    ) {
      sharedWithYouCount += 1;
    }
    switch (row.outcome) {
      case "winning":
        winningCount += 1;
        break;
      case "tying":
        tyingCount += 1;
        break;
      case "losing":
        losingCount += 1;
        break;
      case "missing":
        missingCount += 1;
        break;
      case "only_you":
        onlyYouCount += 1;
        break;
      default:
        break;
    }
    if (row.isQuickWin) quickWinCount += 1;
  }

  return {
    bestRivalAvgPosition,
    losingCount,
    missingCount,
    onlyYouCount,
    quickWinCount,
    sharedWithYouCount,
    topRival: topRivalShare
      ? {
          domain: topRivalShare.domain,
          id: topRivalShare.id,
          label: topRivalShare.label,
          shareOfVoice: topRivalShare.shareOfVoice,
        }
      : null,
    tyingCount,
    winningCount,
    yourAvgPosition: you?.avgPosition ?? null,
    yourRankInSet: yourRankInSet && yourRankInSet > 0 ? yourRankInSet : null,
    yourRankedCount: you?.rankedKeywords ?? 0,
    yourShareOfVoice: you?.shareOfVoice ?? null,
  };
}
