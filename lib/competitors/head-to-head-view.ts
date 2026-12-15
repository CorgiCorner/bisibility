import { classifyHeadToHeadRow } from "./head-to-head-model";
import type { CompetitorColumn, HeadToHeadOutcome, HeadToHeadRow } from "./types";

export type GapPreset = "all" | "quick_wins" | "losing" | "missing" | "winning";
export type GapSortKey = "keyword" | "volume" | "own" | "bestRival" | "gap" | "checkedAt";
export type GapSortDir = "asc" | "desc";

export type HeadToHeadViewCounts = Record<GapPreset, number>;

export type ProjectedHeadToHeadRow = HeadToHeadRow & {
  bestCompetitorDomain: string | null;
  bestCompetitorRank: number | null;
  isQuickWin: boolean;
  outcome: HeadToHeadOutcome;
  ownRank: number | null;
  tags: string[];
  volume: number | null;
  checkedAt: string | null;
};

export function buildGapUrlWithFilters(
  pathname: string,
  currentSearch: string,
  next: { outcome: GapPreset; q: string; rival: string },
): string {
  const params = new URLSearchParams(currentSearch);
  if (next.outcome && next.outcome !== "all") params.set("outcome", next.outcome);
  else params.delete("outcome");
  if (next.rival) params.set("rival", next.rival);
  else params.delete("rival");
  const trimmed = next.q.trim();
  if (trimmed) params.set("q", trimmed);
  else params.delete("q");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function parseGapPreset(raw?: string | null): GapPreset {
  switch (raw?.trim().toLowerCase()) {
    case "quick_wins":
      return "quick_wins";
    case "losing":
      return "losing";
    case "missing":
      return "missing";
    case "winning":
      return "winning";
    default:
      return "all";
  }
}

function projectRowForRival(
  row: HeadToHeadRow,
  columns: readonly CompetitorColumn[],
  rivalDomain: string | null,
): ProjectedHeadToHeadRow {
  const ownDomain = columns[0]?.domain ?? "";
  const ownRank = row.ownRank ?? (ownDomain ? (row.ranks[ownDomain] ?? null) : null);
  const effectiveRivals = columns
    .slice(1)
    .filter((column) => !rivalDomain || column.domain === rivalDomain);
  const competitorRanks = effectiveRivals.flatMap((column) => {
    const rank = row.ranks[column.domain];
    return typeof rank === "number" && rank > 0 ? [{ domain: column.domain, rank }] : [];
  });
  const allRivalsConfirmedAbsent =
    effectiveRivals.length === 0 ||
    effectiveRivals.every((column) => row.rivalConfirmedAbsent?.[column.domain] ?? true);
  const classified = classifyHeadToHeadRow(
    ownRank,
    row.ownConfirmedAbsent ?? ownRank === null,
    competitorRanks,
    allRivalsConfirmedAbsent,
  );
  return {
    ...row,
    ...classified,
    ownRank,
    tags: row.tags ?? [],
    volume: row.volume ?? null,
    checkedAt: row.checkedAt ?? null,
  };
}

function compareNullableNumbers(a: number | null, b: number | null, dir: GapSortDir) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === "asc" ? a - b : b - a;
}

function compareProjectedRows(
  a: ProjectedHeadToHeadRow,
  b: ProjectedHeadToHeadRow,
  key: GapSortKey,
  dir: GapSortDir,
): number {
  const sign = dir === "asc" ? 1 : -1;
  switch (key) {
    case "keyword":
      return a.keyword.localeCompare(b.keyword) * sign;
    case "volume": {
      const diff = compareNullableNumbers(a.volume, b.volume, dir);
      return diff !== 0 ? diff : a.keyword.localeCompare(b.keyword);
    }
    case "own": {
      const diff = compareNullableNumbers(a.ownRank, b.ownRank, dir);
      return diff !== 0 ? diff : a.keyword.localeCompare(b.keyword);
    }
    case "bestRival": {
      const diff = compareNullableNumbers(a.bestCompetitorRank, b.bestCompetitorRank, dir);
      return diff !== 0 ? diff : a.keyword.localeCompare(b.keyword);
    }
    case "gap": {
      const diff = compareNullableNumbers(a.gap, b.gap, dir);
      return diff !== 0 ? diff : a.keyword.localeCompare(b.keyword);
    }
    case "checkedAt": {
      const at = a.checkedAt ? Date.parse(a.checkedAt) : null;
      const bt = b.checkedAt ? Date.parse(b.checkedAt) : null;
      const diff = compareNullableNumbers(at, bt, dir);
      return diff !== 0 ? diff : a.keyword.localeCompare(b.keyword);
    }
  }
}

export function projectHeadToHeadRows(
  rows: readonly HeadToHeadRow[],
  columns: readonly CompetitorColumn[],
  options: {
    preset: GapPreset;
    rivalDomain: string | null;
    search: string;
    sortDir: GapSortDir;
    sortKey: GapSortKey;
  },
): {
  counts: HeadToHeadViewCounts;
  rows: ProjectedHeadToHeadRow[];
} {
  const needle = options.search.trim().toLowerCase();
  const baseRows = rows
    .map((row) => projectRowForRival(row, columns, options.rivalDomain))
    .filter((row) => {
      if (!needle) return true;
      return (
        row.keyword.toLowerCase().includes(needle) ||
        row.tags.some((tag) => tag.toLowerCase().includes(needle))
      );
    });

  const counts: HeadToHeadViewCounts = {
    all: baseRows.length,
    losing: 0,
    missing: 0,
    quick_wins: 0,
    winning: 0,
  };
  for (const row of baseRows) {
    if (row.isQuickWin) counts.quick_wins += 1;
    if (row.outcome === "losing") counts.losing += 1;
    else if (row.outcome === "missing") counts.missing += 1;
    else if (row.outcome === "winning") counts.winning += 1;
  }

  const presetRows = baseRows.filter((row) => {
    switch (options.preset) {
      case "quick_wins":
        return row.isQuickWin;
      case "losing":
        return row.outcome === "losing";
      case "missing":
        return row.outcome === "missing";
      case "winning":
        return row.outcome === "winning";
      default:
        return true;
    }
  });

  const sortedRows = [...presetRows].sort((a, b) =>
    compareProjectedRows(a, b, options.sortKey, options.sortDir),
  );

  return { counts, rows: sortedRows };
}

export function headToHeadGridTemplate(
  columnCount: number,
  options?: { showActions?: boolean; showBestRivalCol?: boolean },
): string {
  const bestRivalTrack = options?.showBestRivalCol ? " minmax(120px,1fr)" : "";
  const actionColTrack = options?.showActions ? " 44px" : "";
  return `minmax(180px,2fr) 78px repeat(${columnCount}, minmax(84px,1fr))${bestRivalTrack} 72px${actionColTrack}`;
}
