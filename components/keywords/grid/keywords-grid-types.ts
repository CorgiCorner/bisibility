import type * as KeywordActions from "@/components/keywords/action-utils";
import type { ImportTopQueriesAction } from "@/components/onboarding/steps/KeywordTopQueryImport";
import type * as FirstCheckActions from "@/components/rank-check/FirstCheckBannerAction";
import type { DataTableDensity } from "@/components/ui/data-table/data-table-types";
import type { ActiveLens, LensLocationOption } from "@/lib/keywords/lens-model";
import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import type { RankTrackerAction } from "@/lib/keywords/rank-tracker-command";
import type {
  RankTrackerListFacets,
  RankTrackerQueryState,
} from "@/lib/keywords/rank-tracker-query-types";
import type {
  CreateSavedViewInput,
  DeleteSavedViewInput,
  KeywordSavedView,
  SavedViewConfig,
} from "@/lib/keywords/saved-view-model";
import type { ProjectCostContext } from "@/lib/queries/cost-calculator";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import type { RankTrackerAiOverviewPresentation } from "@/lib/queries/rank-tracker-ai-overview-model";
import type {
  RankTrackerCompetitorComparison,
  RankTrackerCompetitorOption,
} from "@/lib/queries/rank-tracker-competitor-compare-model";
import type { RankTrackerLocalPresentation } from "@/lib/queries/rank-tracker-local-model";
import type { PositionHistoryDayPoint } from "@/lib/queries/rank-tracker-position-history";
import type { KeywordPersonalViewContext } from "@/lib/saved-views/keyword-personal-context";
import type { ProjectDefaultMarket } from "@/lib/serp/default-market";
import type { ReactNode } from "react";

export type KeywordsGridProps = KeywordActions.KeywordWorkspaceActions & {
  activeViewId?: string | null;
  personalPreferences?: KeywordPersonalViewContext;
  canCreateKeyword: boolean;
  canDeleteKeyword: boolean;
  canManageProviders: boolean;
  canUpdateKeyword: boolean;
  costContext?: ProjectCostContext;
  createSavedViewAction?: (input: CreateSavedViewInput) => Promise<KeywordSavedView>;
  /** A rank-check run a notification linked to, echoed back so the market slice can be stated. */
  deepLinkRunId?: string | null;
  deletableSavedViewIds: readonly string[];
  deleteSavedViewAction?: (input: DeleteSavedViewInput) => Promise<unknown>;
  facets?: RankTrackerListFacets;
  getFirstCheckRunPlanAction: FirstCheckActions.GetFirstCheckRunPlanAction;
  initialAction?: RankTrackerAction | null;
  initialDensity?: DataTableDensity;
  initialAddOpen?: boolean;
  addReturnHref?: string | null;
  initialViewConfig?: SavedViewConfig;
  importTopQueriesAction?: ImportTopQueriesAction;
  keywordDefaults?: ProjectDefaultMarket;
  lens: ActiveLens;
  locations: LensLocationOption[];
  matchedGroupCount?: number;
  matchedTargetCount: number;
  page: number;
  pageCount: number;
  pageSize: RankTrackerQueryState["pageSize"];
  providerConnected?: boolean;
  projectId: string;
  searchConsoleConnected?: boolean;
  projectMarkets?: ProjectMarketsView;
  query: RankTrackerQueryState;
  local?: RankTrackerLocalPresentation;
  aiOverview?: RankTrackerAiOverviewPresentation;
  competitorCompareOptions?: readonly RankTrackerCompetitorOption[];
  competitorComparison?: RankTrackerCompetitorComparison | null;
  rows: MarketGridViewRow[];
  viewDevices?: readonly import("@/lib/keywords/view-devices").KeywordViewDevice[];
  filtered?: boolean;
  positionHistory?: readonly PositionHistoryDayPoint[];
  summary?: ProjectOverviewItem["tracked"];
  runCheckNowAction?: KeywordActions.KeywordDetailActions["runCheckNowAction"];
  savedCount?: number;
  reportControls?: ReactNode;
  savedViews?: KeywordSavedView[];
  tagSuggestions?: readonly string[];
  totalCount?: number;
  updateKeywordAction: KeywordActions.KeywordDetailActions["updateKeywordAction"];
};
