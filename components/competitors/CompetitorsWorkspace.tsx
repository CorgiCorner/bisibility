"use client";

import { ComparisonScopeDrawer } from "@/components/competitors/ComparisonScopeDrawer";
import { CompetitorsComparisonToolbar } from "@/components/competitors/CompetitorsComparisonToolbar";
import { CompetitorsTabContent } from "@/components/competitors/CompetitorsTabContent";
import { CompetitorsWorkspaceHeader } from "@/components/competitors/CompetitorsWorkspaceHeader";
import type { ReplaceMarketsAction } from "@/components/competitors/set/OverrideCell";
import type { RemoveCompetitorAction } from "@/components/competitors/set/RemoveCompetitorDialog";
import type { KeywordWorkspaceActions } from "@/components/keywords/action-utils";
import { DomainModuleSwitcher } from "@/components/research/DomainModuleSwitcher";
import type {
  CompetitorDetails,
  UpdateCompetitorDetailsInput,
} from "@/lib/actions/competitor-set-input";
import type {
  DiscoverOrganicCompetitorsAction,
  ReadCachedOrganicCompetitorsAction,
} from "@/lib/actions/competitors";
import { buildCompetitorMarket } from "@/lib/competitors/competitor-market-model";
import { useCompetitorDraft } from "@/lib/competitors/draft-store";
import {
  type CompetitorSavedViewConfig,
  competitorSavedViewHref,
} from "@/lib/competitors/saved-view-model";
import { competitorViewLegacyScope } from "@/lib/competitors/saved-view-v2-model";
import type { CompetitorFilter, CompetitorsViewModel } from "@/lib/competitors/types";
import {
  type CompetitorWorkspaceTab,
  defaultCompetitorTab,
} from "@/lib/competitors/workspace-navigation";
import type { DeleteSavedViewInput } from "@/lib/keywords/saved-view-model";
import type { CompetitorDiscoveryData } from "@/lib/queries/competitor-discovery";
import type { CompetitorSetSettingsModel } from "@/lib/queries/competitor-set-settings";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { ProjectRef } from "@/lib/routing/app-path";
import type { KeywordPersonalViewContext } from "@/lib/saved-views/keyword-personal-context";
import type {
  CompetitorSavedView,
  CreateProjectSavedViewInput,
  SavedViewResource,
} from "@/lib/saved-views/model";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type CompetitorsWorkspaceProps = Partial<Pick<KeywordWorkspaceActions, "addKeywordsAction">> & {
  activeTab?: CompetitorWorkspaceTab;
  activeViewId: string | null;
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  addManualCompetitorAction?: (
    input: CompetitorDetails & { projectId: string },
  ) => Promise<unknown>;
  canCreate: boolean;
  canCreateAlert?: boolean;
  canCreateSharedView?: boolean;
  canDelete: boolean;
  canUpdate: boolean;
  competitorSet?: CompetitorSetSettingsModel | null;
  confirmSuggestedAction?: (input: unknown) => Promise<unknown>;
  createSavedViewAction?: (input: CreateProjectSavedViewInput) => Promise<SavedViewResource>;
  deletableSavedViewIds: readonly string[];
  deleteSavedViewAction?: (input: DeleteSavedViewInput) => Promise<unknown>;
  discoverCompetitorsAction?: DiscoverOrganicCompetitorsAction;
  discoveryData?: CompetitorDiscoveryData | null;
  dismissSuggestionAction?: (input: unknown) => Promise<unknown>;
  explicitViewParam?: string | null;
  initialFilter: CompetitorFilter;
  initialOutcome?: string | null;
  initialQuery?: string | null;
  initialRival?: string | null;
  personalViews?: KeywordPersonalViewContext;
  projectDomain?: string;
  projectMarkets?: ProjectMarketsView;
  projectRef: ProjectRef;
  readCachedCompetitorsAction?: ReadCachedOrganicCompetitorsAction;
  removeCompetitorAction?: RemoveCompetitorAction;
  replaceMarketsAction?: ReplaceMarketsAction;
  savedViews: CompetitorSavedView[];
  updateCompetitorAction?: (input: UpdateCompetitorDetailsInput) => Promise<unknown>;
  view: CompetitorsViewModel;
};

export function CompetitorsWorkspace({
  activeTab: requestedTab,
  activeViewId,
  addCompetitorAction,
  addKeywordsAction,
  addManualCompetitorAction,
  canCreate,
  canCreateAlert = false,
  canCreateSharedView = false,
  canDelete,
  canUpdate,
  competitorSet,
  confirmSuggestedAction,
  createSavedViewAction,
  deletableSavedViewIds,
  deleteSavedViewAction,
  discoverCompetitorsAction,
  discoveryData,
  dismissSuggestionAction,
  explicitViewParam,
  initialFilter,
  initialOutcome,
  initialQuery,
  initialRival,
  personalViews,
  projectDomain,
  projectMarkets,
  projectRef,
  readCachedCompetitorsAction,
  removeCompetitorAction,
  replaceMarketsAction,
  savedViews,
  updateCompetitorAction,
  view,
}: Readonly<CompetitorsWorkspaceProps>) {
  const router = useRouter();
  const [scopeOpen, setScopeOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);

  const activeTab = requestedTab ?? defaultCompetitorTab(view.managedCompetitors.length);
  const rawMarket = view.market;
  const draftKey = `competitors:${personalViews?.scopeKey ?? view.projectId}:${rawMarket?.key ?? "invalid"}:${activeViewId ?? "base"}`;
  const draft = useCompetitorDraft(draftKey, initialFilter);
  const activeFilter = useMemo(() => {
    if (!rawMarket) return initialFilter;
    const validIds = new Set(rawMarket.observations.map((observation) => observation.id));
    const activeTag =
      draft.filter.tag && rawMarket.tags.includes(draft.filter.tag) ? draft.filter.tag : null;
    return {
      excludedKeywordIds: draft.filter.excludedKeywordIds.filter((id) => validIds.has(id)),
      position: draft.filter.position,
      tag: activeTag,
    } satisfies CompetitorFilter;
  }, [draft.filter, initialFilter, rawMarket]);

  const market = useMemo(
    () => (rawMarket ? buildCompetitorMarket(rawMarket, activeFilter) : null),
    [activeFilter, rawMarket],
  );
  const trackedDomains = view.managedCompetitors.map((c) => c.domain);
  const requestedLocation = view.scope
    ? view.markets.find((item) => item.locationId === view.scope?.locationId)
    : null;
  const requestedScope = view.scope;

  const activeSavedView =
    personalViews?.views
      .filter((savedView) => savedView.surface === "competitors")
      .find((savedView) => savedView.id === activeViewId) ??
    savedViews.find((savedView) => savedView.id === activeViewId) ??
    null;
  const config: CompetitorSavedViewConfig | null = requestedScope
    ? { filters: activeFilter, scope: requestedScope, surface: "competitors", version: 1 }
    : null;
  const scopeModified = Boolean(
    activeSavedView &&
      config &&
      (activeSavedView.config.scope.device !== config.scope.device ||
        activeSavedView.config.scope.engine !== config.scope.engine ||
        activeSavedView.config.scope.locationId !== config.scope.locationId),
  );

  function discardChanges() {
    draft.clear();
    if (!personalViews && scopeModified && activeSavedView) {
      router.push(
        competitorSavedViewHref(
          projectRef,
          activeSavedView.id,
          competitorViewLegacyScope(activeSavedView.config),
          activeTab,
        ),
      );
    }
  }

  const linkViewId = explicitViewParam !== undefined ? explicitViewParam : activeViewId;
  const evidence = discoveryData?.suggestionEvidence ?? view.suggestionEvidence ?? [];
  const discoveredCount = view.suggestions.length;
  const gapOpportunityCount =
    (market?.summary?.losingCount ?? 0) + (market?.summary?.missingCount ?? 0);
  const showComparisonChrome =
    (activeTab === "overview" || activeTab === "gap") &&
    view.managedCompetitors.length > 0 &&
    Boolean(market && rawMarket && requestedScope && config);

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {projectDomain ? (
        <DomainModuleSwitcher active="competitors" projectRef={projectRef} target={projectDomain} />
      ) : null}

      <CompetitorsWorkspaceHeader
        activeTab={activeTab}
        activeViewId={linkViewId}
        canCreate={canCreate}
        discoveredCount={discoveredCount}
        gapOpportunityCount={gapOpportunityCount}
        managedCount={view.managedCompetitors.length}
        projectDomain={projectDomain}
        projectId={view.projectId}
        projectRef={projectRef}
        scope={view.scope}
        suggestions={view.suggestions}
      />

      {showComparisonChrome && market && config ? (
        <CompetitorsComparisonToolbar
          activeFilter={activeFilter}
          activeTab={activeTab}
          activeViewId={activeViewId}
          canCreateSharedView={canCreateSharedView}
          config={config}
          createSavedViewAction={createSavedViewAction}
          deletableSavedViewIds={deletableSavedViewIds}
          deleteSavedViewAction={deleteSavedViewAction}
          linkViewId={linkViewId}
          market={market}
          modified={draft.modified || scopeModified}
          onClearDraft={draft.clear}
          onDiscard={discardChanges}
          onFilterChange={draft.setFilter}
          onOpenScope={() => setScopeOpen(true)}
          personalViews={personalViews}
          projectId={view.projectId}
          projectMarkets={projectMarkets}
          projectRef={projectRef}
          savedViews={savedViews}
          view={view}
        />
      ) : null}

      <CompetitorsTabContent
        activeFilter={activeFilter}
        activeTab={activeTab}
        activeViewId={linkViewId}
        addCompetitorAction={addCompetitorAction}
        addKeywordsAction={addKeywordsAction}
        addManualCompetitorAction={addManualCompetitorAction}
        canCreate={canCreate}
        canCreateAlert={canCreateAlert}
        canDelete={canDelete}
        canUpdate={canUpdate}
        competitorSet={competitorSet}
        confirmSuggestedAction={confirmSuggestedAction}
        discoverCompetitorsAction={discoverCompetitorsAction}
        discoveryData={discoveryData}
        dismissSuggestionAction={dismissSuggestionAction}
        evidence={evidence}
        initialOutcome={initialOutcome}
        initialQuery={initialQuery}
        initialRival={initialRival}
        market={market}
        onFilterChange={draft.setFilter}
        onTrackClose={() => setTrackOpen(false)}
        onTrackOpen={() => setTrackOpen(true)}
        projectDomain={projectDomain}
        projectMarkets={projectMarkets}
        projectRef={projectRef}
        rawMarket={rawMarket}
        readCachedCompetitorsAction={readCachedCompetitorsAction}
        removeCompetitorAction={removeCompetitorAction}
        replaceMarketsAction={replaceMarketsAction}
        requestedLocation={requestedLocation}
        requestedScope={requestedScope}
        trackOpen={trackOpen}
        trackedDomains={trackedDomains}
        updateCompetitorAction={updateCompetitorAction}
        view={view}
      />

      {rawMarket ? (
        <ComparisonScopeDrawer
          filter={activeFilter}
          market={rawMarket}
          onChange={draft.setFilter}
          onClose={() => setScopeOpen(false)}
          open={scopeOpen}
        />
      ) : null}
    </div>
  );
}
