import type { TrackedKeywordsBucketSummary } from "./projects-overview-helpers";
import type { RankTrackerQualityRow } from "./rank-tracker-report-model";

/** Summarizes the full matched keyword cohort before page slicing. */
export function summarizeRankTrackerRows(
  rows: readonly RankTrackerQualityRow[],
): TrackedKeywordsBucketSummary {
  const summary: TrackedKeywordsBucketSummary = {
    avgPosition: null,
    checked: 0,
    declined: 0,
    improved: 0,
    lastCheckedAt: null,
    pos21Plus: 0,
    top11_20: 0,
    top3: 0,
    top4_10: 0,
    total: rows.length,
  };
  let posSum = 0;
  let latestMs = 0;
  for (const row of rows) {
    const checkedAt = row.lastCheckAt ? new Date(row.lastCheckAt).getTime() : 0;
    if (Number.isFinite(checkedAt) && checkedAt > latestMs) latestMs = checkedAt;
    const current =
      row.rankQuality?.current ??
      (row.hasRankData && typeof row.position === "number" && row.position > 0
        ? { evidence: "positive" as const, position: row.position }
        : null);
    if (current?.evidence === "positive" && typeof current.position === "number") {
      summary.checked += 1;
      posSum += current.position;
      if (current.position <= 3) summary.top3 += 1;
      else if (current.position <= 10) summary.top4_10 += 1;
      else if (current.position <= 20) summary.top11_20 += 1;
      else summary.pos21Plus += 1;
    }
    const movement = row.rankQuality?.movement ?? null;
    if (typeof movement === "number") {
      if (movement > 0) summary.improved += 1;
      else if (movement < 0) summary.declined += 1;
    }
  }
  if (summary.checked > 0) {
    summary.avgPosition = Number((posSum / summary.checked).toFixed(1));
  }
  if (latestMs > 0) {
    summary.lastCheckedAt = new Date(latestMs).toISOString();
  }
  return summary;
}
