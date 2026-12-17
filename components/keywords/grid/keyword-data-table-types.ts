import type {
  KeywordDetailActions,
  KeywordWorkspaceActions,
} from "@/components/keywords/action-utils";
import type { LocalizedKeywordFilterChip } from "@/components/keywords/filters/keyword-filter-presentation";
import type { DataTableDensity } from "@/components/ui/data-table/data-table-types";
import type { CostRateInfo } from "@/lib/cost-estimate/project-estimate";
import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import type { RankTrackerQueryState } from "@/lib/keywords/rank-tracker-query-types";
import type { MarketScope } from "@/lib/markets/market-scope";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { RankTrackerAiOverviewPresentation } from "@/lib/queries/rank-tracker-ai-overview-model";
import type {
  RankTrackerCompareFilter,
  RankTrackerCompetitorComparison,
} from "@/lib/queries/rank-tracker-competitor-compare-model";
import type { RankTrackerLocalPresentation } from "@/lib/queries/rank-tracker-local-model";
import type { KeywordPersonalViewContext } from "@/lib/saved-views/keyword-personal-context";
import type { SerpDepth } from "@/lib/serp/constants";
import type { ReactNode } from "react";
import type { KeywordNoRowsState } from "./KeywordTableStatus";

export type KeywordDataTableProps = Omit<KeywordWorkspaceActions, "addKeywordsAction"> &
  Pick<KeywordDetailActions, "updateKeywordAction"> & {
    canDeleteKeyword: boolean;
    canUpdateKeyword: boolean;
    filterChips: LocalizedKeywordFilterChip[];
    filterCount: number;
    initialDensity?: DataTableDensity;
    matchedGroupCount?: number;
    matchedTargetCount: number;
    marketScope?: MarketScope | null;
    page: number;
    pageCount: number;
    pageSize: RankTrackerQueryState["pageSize"];
    query: RankTrackerQueryState;
    onClearFilters: () => void;
    onOpenExport: (selectedIds: string[]) => void;
    onOpenFilters: () => void;
    onRemoveFilter: (key: string) => void;
    onQueryNavigation?: () => void;
    onRunChecks: (keywordIds: string[], depth?: SerpDepth) => void;
    onSearchChange: (value: string) => void;
    onSearchCommit?: () => void;
    pendingCheckIds: ReadonlySet<string>;
    providerConnected?: boolean;
    providerRate?: CostRateInfo;
    projectId: string;
    projectMarkets?: ProjectMarketsView;
    rankTrackerPath?: string;
    local?: RankTrackerLocalPresentation;
    aiOverview?: RankTrackerAiOverviewPresentation;
    compareFilter?: RankTrackerCompareFilter;
    competitorComparison?: RankTrackerCompetitorComparison | null;
    rows: MarketGridViewRow[];
    viewDevices?: readonly import("@/lib/keywords/view-devices").KeywordViewDevice[];
    noRowsState?: KeywordNoRowsState;
    searchValue: string;
    savedViewControl?: ReactNode;
    personalPreferences?: KeywordPersonalViewContext;
    scopeChip?: ReactNode;
  };
