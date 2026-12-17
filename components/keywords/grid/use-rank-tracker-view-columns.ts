"use client";
import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import type { KeywordRow } from "@/lib/queries/keyword-row-types";
import type { RankTrackerAiOverviewPresentation } from "@/lib/queries/rank-tracker-ai-overview-model";
import type { RankTrackerCompetitorComparison } from "@/lib/queries/rank-tracker-competitor-compare-model";
import type { RankTrackerLocalPresentation } from "@/lib/queries/rank-tracker-local-model";
import { useKeywordAiOverviewColumns } from "./KeywordAiOverviewColumns";
import { useKeywordCompetitorColumns } from "./KeywordCompetitorColumns";
import { useKeywordLocalColumns } from "./KeywordLocalColumns";

export function useRankTrackerViewColumns(
  columns: readonly DataTableColumn<KeywordRow>[],
  local: RankTrackerLocalPresentation | undefined,
  aiOverview: RankTrackerAiOverviewPresentation | undefined,
  competitorComparison?: RankTrackerCompetitorComparison | null,
) {
  const localColumns = useKeywordLocalColumns(columns, local?.facts ?? []);
  const aiColumns = useKeywordAiOverviewColumns(columns, aiOverview?.facts ?? []);
  const compareColumns = useKeywordCompetitorColumns(
    columns,
    !local && !aiOverview ? competitorComparison : null,
  );
  if (local) return localColumns;
  if (aiOverview) return aiColumns;
  return compareColumns;
}
