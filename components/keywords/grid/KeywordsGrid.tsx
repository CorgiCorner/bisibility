"use client";

import { ReplaySurface } from "@/components/analytics/ReplaySurface";
import {
  type KeywordExportTarget,
  keywordExportTarget,
} from "@/components/keywords/export-target-model";
import { useKeywordImport } from "@/components/keywords/import/KeywordImportProvider";
import { useMarketContext } from "@/components/markets/MarketContextProvider";
import { useRunPreflight } from "@/components/rank-runs/useRunPreflight";
import { RankTrackerTabs } from "@/components/rank-tracker/RankTrackerTabs";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import { removeFilterChip } from "@/lib/keywords/keyword-filter-model";
import {
  clearRankTrackerGridFilters,
  filterFieldsForChip,
  patchRankTrackerFilters,
} from "@/lib/keywords/rank-tracker-navigation";
import { marketRunPartition, resolveMarketScope } from "@/lib/markets/market-scope";
import { appPath, marketPath } from "@/lib/routing/app-path";
import type { SerpDepth } from "@/lib/serp/constants";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { KeywordDataTable } from "./KeywordDataTable";
import { KeywordsGridDialogBundle } from "./KeywordsGridDialogBundle";
import type { AddKeywordDraft } from "./KeywordsGridDialogs";
import { KeywordsGridEmpty } from "./KeywordsGridEmpty";
import { KeywordsGridScopeChip } from "./KeywordsGridFilterOverlays";
import { KeywordsGridNoticeBlock } from "./KeywordsGridNoticeBlock";
import { KeywordsGridScopeView } from "./KeywordsGridScopeView";
import { KeywordsGridServerFilters } from "./KeywordsGridServerFilters";
import { KeywordsGridSummarySection } from "./KeywordsGridSummarySection";
import { RankTrackerAddKeyword } from "./KeywordsToolbarActions";
import { emptyCheckStates } from "./keyword-empty-check-states";
import { keywordNoRowsState } from "./keyword-scope-summary";
import { initialAddKeywordDraft } from "./keywords-grid-initial-state";
import type { KeywordsGridProps } from "./keywords-grid-types";
import { RankTrackerCompetitorBar, useRankTrackerCompare } from "./RankTrackerCompetitorBar";
import { useRankTrackerNavigation } from "./use-flat-rank-tracker-navigation";
import { useKeywordsGridViewState } from "./use-keywords-grid-view-state";

export function KeywordsGrid(props: KeywordsGridProps) {
  const runText = useTranslations("shared.rankPreflight");
  const t = useTranslations("projectRankTracker.keywordImport.management.grid");
  const { query, rows, projectId } = props;
  const activeViewId = props.activeViewId ?? null;
  const savedViews = props.savedViews ?? [];
  const { readOnly } = useProjectWriteMode();
  const { openKeywordImport } = useKeywordImport();
  // The URL, never a cookie, decides which market this page stands in; an unnameable market
  // resolves to null so no surface labels a spend with a guess.
  const marketContext = useMarketContext();
  const marketScope = resolveMarketScope(marketContext, props.projectMarkets?.markets);
  const [addDraft, setAddDraft] = useState(() =>
    initialAddKeywordDraft(
      props.canCreateKeyword,
      props.initialAddOpen ?? false,
      props.addReturnHref,
    ),
  );
  const [draftFilters, setDraftFilters] = useState(query.filters);
  const [exportTarget, setExportTarget] = useState<KeywordExportTarget | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(query.search);
  const keywordsPath = marketContext.market
    ? marketPath(projectId, marketContext.market.ref, "rank-tracker")
    : appPath(projectId, "rank-tracker");
  const { compareFilter, showCompareBar, visibleRows, barProps } = useRankTrackerCompare(
    rows,
    props.competitorCompareOptions,
    props.competitorComparison,
    Boolean(props.local || props.aiOverview),
    keywordsPath,
    projectId,
  );
  const preflight = useRunPreflight({ projectId, providerId: props.costContext?.providerId });
  const { capturedFilters, currentViewConfig, filterChips, targetRows } = useKeywordsGridViewState({
    activeLens: query.lens,
    filters: query.filters,
    locations: props.locations,
    rows,
    searchValue,
    t,
  });
  const { markSearchCommitted, navigateQuery, onSearchChange, onSearchCommit, resetScope } =
    useRankTrackerNavigation({ keywordsPath, query, searchValue, setSearchValue });
  const openAddDrawer = (keyword = "", tab: AddKeywordDraft["tab"] = "manual") =>
    setAddDraft({ keyword, open: true, tab });
  const openImport = () =>
    openKeywordImport(projectId, {
      markets: props.projectMarkets?.markets ?? [],
      initialMarketKey: marketScope?.canonicalKey,
    });
  const locationFiltered = !marketContext.market && Boolean(query.lens.locationId);
  const scopeView = KeywordsGridScopeView({
    activeFiltersSummary: capturedFilters,
    activeViewId,
    config: currentViewConfig,
    createSavedViewAction: props.createSavedViewAction,
    deletableSavedViewIds: props.deletableSavedViewIds,
    deleteSavedViewAction: props.deleteSavedViewAction,
    projectId,
    savedViews,
  });
  const buildExportTarget = (selectedIds: string[] = []) =>
    keywordExportTarget({
      filterChips,
      filteredRows: targetRows,
      flatServerQuery: query,
      matchedTargetCount: props.matchedTargetCount,
      rows: targetRows,
      searchValue,
      selectedIds,
    });
  const requestRunChecks = (keywordIds: string[], depth?: SerpDepth) =>
    void preflight.requestRows(
      targetRows.filter((r) => keywordIds.includes(r.id)),
      depth,
      props.costContext?.depth,
    );
  const runMarket = () => {
    if (!readOnly && props.canUpdateKeyword && marketScope && marketScope.status !== "paused") {
      void preflight.requestMarket(marketScope, props.costContext?.depth);
    }
  };
  const marketKeywordCount = marketScope
    ? props.locations.find((location) => location.id === marketScope.canonicalKey)?.count
    : undefined;
  const scopedRunIds = marketRunPartition(targetRows, marketScope).inMarketIds;
  const dialogs = (
    <KeywordsGridDialogBundle
      {...props}
      addDraft={addDraft}
      exportTarget={exportTarget}
      marketScope={marketScope}
      exportSupported={!props.local}
      onExport={() => !props.local && setExportTarget(buildExportTarget())}
      onFilter={() => {
        setDraftFilters(query.filters);
        setFiltersOpen(true);
      }}
      onImport={openImport}
      onRunChecks={marketScope ? runMarket : () => requestRunChecks(scopedRunIds)}
      openAddDrawer={openAddDrawer}
      pendingRows={targetRows.length}
      preflightDialog={preflight.dialog}
      requestRows={targetRows}
      scopedRows={marketScope ? (marketKeywordCount ?? 0) : scopedRunIds.length}
      setAddDraft={setAddDraft}
      setExportTarget={setExportTarget}
    />
  );
  const empty = (marketKeywordCount ?? props.totalCount) === 0;
  const localBlocked = props.local && props.local.context.state !== "ready";
  // Only the project-level empty card offers import itself; everywhere else it is in the header.
  const headerImport = empty && !marketScope && !localBlocked ? undefined : openImport;
  const header = (
    <>
      <RankTrackerTabs
        activeTab="tracked"
        projectRef={projectId}
        savedCount={props.savedCount ?? 0}
        trackedCount={props.totalCount ?? props.matchedTargetCount}
        actions={
          props.canCreateKeyword ? (
            <RankTrackerAddKeyword onAdd={() => openAddDrawer()} onImport={headerImport} />
          ) : undefined
        }
      />
      {props.reportControls}
    </>
  );
  if (localBlocked || empty) {
    return (
      <div className="grid min-w-0 gap-4">
        {header}
        {localBlocked ? (
          dialogs
        ) : (
          <KeywordsGridEmpty
            {...props}
            dialogs={dialogs}
            marketScope={marketScope}
            onImportCsv={openImport}
            openAddDrawer={openAddDrawer}
          />
        )}
      </div>
    );
  }
  const emptyRankCheckStates = emptyCheckStates(targetRows);
  const noRowsState =
    props.page > 1 && rows.length === 0
      ? { description: t("pageUnavailableDescription"), title: t("pageUnavailableTitle") }
      : rows.length === 0
        ? keywordNoRowsState({
            filterChips,
            hasNoRankData: emptyRankCheckStates.length > 0,
            hasSearch: Boolean(searchValue.trim()),
            lens: query.lens,
            onResetScope: resetScope,
            options: props.locations,
            t,
          })
        : undefined;
  const providerRate = props.costContext
    ? {
        overrideCents: props.costContext.costPerCheckCents,
        providerId: props.costContext.providerId,
      }
    : undefined;
  const scopeChip = locationFiltered ? (
    <KeywordsGridScopeChip
      activeViewId={activeViewId}
      keywordsPath={keywordsPath}
      lens={query.lens}
      locationOptions={props.locations}
      query={query}
    />
  ) : undefined;
  return (
    <ReplaySurface kind="rank-tracker" className="grid w-full min-w-0 gap-4">
      {header}
      <KeywordsGridSummarySection
        filtered={props.filtered}
        hideChart={Boolean(props.local || props.aiOverview)}
        navigateQuery={navigateQuery}
        positionHistory={props.positionHistory}
        query={query}
        summary={props.summary}
      />
      {dialogs}
      <KeywordsGridNoticeBlock
        {...props}
        emptyRankCheckStates={emptyRankCheckStates}
        marketScope={marketScope}
      />
      {marketScope && props.canUpdateKeyword ? (
        <div className="flex justify-end">
          <Button
            disabled={readOnly || preflight.opening || marketScope.status === "paused"}
            onClick={runMarket}
            size="sm"
            variant="secondary"
          >
            {runText("runMarket")}
          </Button>
        </div>
      ) : null}
      {showCompareBar ? <RankTrackerCompetitorBar {...barProps} /> : null}
      <KeywordDataTable
        {...props}
        compareFilter={compareFilter}
        competitorComparison={props.competitorComparison}
        rows={visibleRows}
        providerRate={providerRate}
        matchedGroupCount={props.matchedGroupCount}
        filterChips={filterChips}
        filterCount={filterChips.length + Number(locationFiltered)}
        noRowsState={noRowsState}
        savedViewControl={scopeView}
        onClearFilters={() =>
          navigateQuery(...clearRankTrackerGridFilters(query, locationFiltered))
        }
        onOpenExport={(selectedIds) => setExportTarget(buildExportTarget(selectedIds))}
        onOpenFilters={() => {
          setDraftFilters(query.filters);
          setFiltersOpen(true);
        }}
        onQueryNavigation={markSearchCommitted}
        onRemoveFilter={(key) =>
          navigateQuery(patchRankTrackerFilters(query, removeFilterChip(query.filters, key)), [
            ...filterFieldsForChip(key),
            "page",
          ])
        }
        onRunChecks={requestRunChecks}
        onSearchChange={onSearchChange}
        onSearchCommit={onSearchCommit}
        pendingCheckIds={new Set<string>()}
        marketScope={marketScope}
        rankTrackerPath={keywordsPath}
        searchValue={searchValue}
        scopeChip={scopeChip}
      />
      <KeywordsGridServerFilters
        activeViewId={activeViewId}
        draftFilters={draftFilters}
        facets={props.facets}
        keywordsPath={keywordsPath}
        lens={query.lens}
        locationOptions={props.locations}
        navigateQuery={navigateQuery}
        onClose={() => setFiltersOpen(false)}
        open={filtersOpen}
        query={query}
        rows={targetRows}
        setDraftFilters={setDraftFilters}
      />
    </ReplaySurface>
  );
}
