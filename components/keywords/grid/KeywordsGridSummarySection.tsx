"use client";

import { RankTrackerPositionHistory } from "@/components/rank-tracker/RankTrackerPositionHistory";
import { RankTrackerSummaryStrip } from "@/components/rank-tracker/RankTrackerSummaryStrip";
import { patchRankTrackerFilters } from "@/lib/keywords/rank-tracker-navigation";
import type {
  RankTrackerQueryField,
  RankTrackerQueryState,
} from "@/lib/keywords/rank-tracker-query-types";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import type { PositionHistoryDayPoint } from "@/lib/queries/rank-tracker-position-history";

export function KeywordsGridSummarySection({
  filtered,
  hideChart,
  navigateQuery,
  positionHistory,
  query,
  summary,
}: Readonly<{
  filtered?: boolean;
  hideChart: boolean;
  navigateQuery: (next: RankTrackerQueryState, present: RankTrackerQueryField[]) => void;
  positionHistory?: readonly PositionHistoryDayPoint[];
  query: RankTrackerQueryState;
  summary?: ProjectOverviewItem["tracked"];
}>) {
  return (
    <>
      {summary && (summary.total > 0 || filtered) ? (
        <RankTrackerSummaryStrip
          activeChange={query.filters.change}
          filtered={filtered}
          onToggleChange={(next) => {
            const change = query.filters.change === next ? "any" : next;
            navigateQuery(patchRankTrackerFilters(query, { ...query.filters, change }), [
              "change",
              "page",
            ]);
          }}
          tracked={summary}
        />
      ) : null}
      {positionHistory && positionHistory.length > 0 && !hideChart ? (
        <RankTrackerPositionHistory
          activePositions={query.filters.position}
          onTogglePositionBucket={(bucket) => {
            const exists = query.filters.position.includes(bucket);
            const position = exists
              ? query.filters.position.filter((id) => id !== bucket)
              : [...query.filters.position, bucket];
            navigateQuery(patchRankTrackerFilters(query, { ...query.filters, position }), [
              "position",
              "page",
            ]);
          }}
          series={positionHistory}
        />
      ) : null}
    </>
  );
}
