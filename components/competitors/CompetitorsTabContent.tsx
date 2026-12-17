"use client";

import { CompetitorsDiscoverTab } from "@/components/competitors/CompetitorsDiscoverTab";
import { CompetitorsOverviewTab } from "@/components/competitors/CompetitorsOverviewTab";
import { CompetitorsTabEmptyState } from "@/components/competitors/CompetitorsWorkspaceStates";
import { HeadToHeadTable } from "@/components/competitors/HeadToHeadTable";
import { CompetitorSetTable } from "@/components/competitors/set/CompetitorSetTable";
import type { ReplaceMarketsAction } from "@/components/competitors/set/OverrideCell";
import type { RemoveCompetitorAction } from "@/components/competitors/set/RemoveCompetitorDialog";
import type { KeywordWorkspaceActions } from "@/components/keywords/action-utils";
import type {
  CompetitorDetails,
  UpdateCompetitorDetailsInput,
} from "@/lib/actions/competitor-set-input";
import type {
  DiscoverOrganicCompetitorsAction,
  ReadCachedOrganicCompetitorsAction,
} from "@/lib/actions/competitors";
import { downloadCompetitorMarketCsv } from "@/lib/competitors/competitor-csv";
import type {
  CompetitorDiscoveryEvidenceItem,
  CompetitorFilter,
  CompetitorMarket,
  CompetitorMarketData,
  CompetitorsViewModel,
} from "@/lib/competitors/types";
import type { CompetitorWorkspaceTab } from "@/lib/competitors/workspace-navigation";
import type { CompetitorDiscoveryData } from "@/lib/queries/competitor-discovery";
import type { CompetitorSetSettingsModel } from "@/lib/queries/competitor-set-settings";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { ProjectRef } from "@/lib/routing/app-path";

type CompetitorsTabContentProps = {
  activeFilter: CompetitorFilter;
  activeTab: CompetitorWorkspaceTab;
  activeViewId: string | null;
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  addKeywordsAction?: KeywordWorkspaceActions["addKeywordsAction"];
  addManualCompetitorAction?: (
    input: CompetitorDetails & { projectId: string },
  ) => Promise<unknown>;
  canCreate: boolean;
  canCreateAlert?: boolean;
  canDelete: boolean;
  canUpdate: boolean;
  competitorSet?: CompetitorSetSettingsModel | null;
  confirmSuggestedAction?: (input: unknown) => Promise<unknown>;
  discoverCompetitorsAction?: DiscoverOrganicCompetitorsAction;
  discoveryData?: CompetitorDiscoveryData | null;
  dismissSuggestionAction?: (input: unknown) => Promise<unknown>;
  evidence: readonly CompetitorDiscoveryEvidenceItem[];
  initialOutcome?: string | null;
  initialQuery?: string | null;
  initialRival?: string | null;
  market: CompetitorMarket | null;
  onFilterChange: (filter: CompetitorFilter) => void;
  onTrackClose: () => void;
  onTrackOpen: () => void;
  projectDomain?: string;
  projectMarkets?: ProjectMarketsView;
  projectRef: ProjectRef;
  rawMarket: CompetitorMarketData | null;
  readCachedCompetitorsAction?: ReadCachedOrganicCompetitorsAction;
  removeCompetitorAction?: RemoveCompetitorAction;
  replaceMarketsAction?: ReplaceMarketsAction;
  requestedLocation: CompetitorsViewModel["markets"][number] | null | undefined;
  requestedScope: CompetitorsViewModel["scope"];
  trackOpen: boolean;
  trackedDomains: readonly string[];
  updateCompetitorAction?: (input: UpdateCompetitorDetailsInput) => Promise<unknown>;
  view: CompetitorsViewModel;
};

export function CompetitorsTabContent({
  activeFilter,
  activeTab,
  activeViewId,
  addCompetitorAction,
  addKeywordsAction,
  addManualCompetitorAction,
  canCreate,
  canCreateAlert = false,
  canDelete,
  canUpdate,
  competitorSet,
  confirmSuggestedAction,
  discoverCompetitorsAction,
  discoveryData,
  dismissSuggestionAction,
  evidence,
  initialOutcome,
  initialQuery,
  initialRival,
  market,
  onFilterChange,
  onTrackClose,
  onTrackOpen,
  projectDomain,
  projectMarkets,
  projectRef,
  rawMarket,
  readCachedCompetitorsAction,
  removeCompetitorAction,
  replaceMarketsAction,
  requestedLocation,
  requestedScope,
  trackOpen,
  trackedDomains,
  updateCompetitorAction,
  view,
}: Readonly<CompetitorsTabContentProps>) {
  if (activeTab === "discover") {
    return (
      <CompetitorsDiscoverTab
        addCompetitorAction={addCompetitorAction}
        canCreate={canCreate}
        canUpdate={canUpdate}
        confirmSuggestedAction={confirmSuggestedAction}
        discoverAction={discoverCompetitorsAction}
        discoveryContext={discoveryData?.context}
        dismissSuggestionAction={dismissSuggestionAction}
        initialDiscovered={view.discoveredCompetitors}
        locationId={view.market?.locationId ?? view.markets[0]?.locationId}
        projectDomain={projectDomain}
        projectId={view.projectId}
        projectRef={projectRef}
        readCachedAction={readCachedCompetitorsAction}
        suggestionEvidence={evidence}
        trackedDomains={trackedDomains}
      />
    );
  }

  if (activeTab === "tracked" && competitorSet) {
    return (
      <CompetitorSetTable
        addCompetitor={addManualCompetitorAction}
        canCreate={canCreate}
        canCreateAlert={canCreateAlert}
        canDelete={canDelete}
        canEdit={canUpdate}
        competitors={competitorSet.competitors}
        markets={competitorSet.markets}
        projectId={view.projectId}
        projectRef={projectRef}
        removeCompetitor={removeCompetitorAction}
        replaceMarkets={replaceMarketsAction}
        updateCompetitor={updateCompetitorAction}
      />
    );
  }

  if (!market || !rawMarket || view.managedCompetitors.length === 0) {
    return (
      <CompetitorsTabEmptyState
        activeTab={activeTab}
        activeViewId={activeViewId}
        addKeywordsAction={addKeywordsAction}
        onTrackClose={onTrackClose}
        onTrackOpen={onTrackOpen}
        projectMarkets={projectMarkets}
        projectRef={projectRef}
        requestedLocation={requestedLocation}
        requestedScope={requestedScope}
        trackOpen={trackOpen}
        view={view}
      />
    );
  }

  if (activeTab === "gap") {
    return (
      <HeadToHeadTable
        initialOutcome={initialOutcome}
        initialQuery={initialQuery}
        initialRival={initialRival}
        key={`${market.key}:${initialOutcome ?? ""}:${initialRival ?? ""}:${initialQuery ?? ""}`}
        market={market}
        onExport={(filteredRows) => downloadCompetitorMarketCsv(market, filteredRows)}
        onResetPositionFilter={() => onFilterChange({ ...activeFilter, position: "all" })}
        positionFilter={activeFilter.position}
        projectRef={projectRef}
      />
    );
  }

  return (
    <CompetitorsOverviewTab
      activeFilter={activeFilter}
      activeViewId={activeViewId}
      canDelete={canDelete}
      canUpdate={canUpdate}
      market={market}
      onFilterChange={onFilterChange}
      projectId={view.projectId}
      projectRef={projectRef}
      scope={view.scope}
    />
  );
}
