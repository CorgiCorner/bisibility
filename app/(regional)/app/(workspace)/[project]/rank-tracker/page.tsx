import { MonitoringAccountBlocks } from "@/components/integrations/provider-recovery/MonitoringAccountBlocks";
import { KeywordPresentationDraftProvider } from "@/components/keywords/grid/KeywordPresentationDraftProvider";
import { KeywordsGrid } from "@/components/keywords/grid/KeywordsGrid";
import { RankTrackerReportScopeControl } from "@/components/keywords/grid/RankTrackerReportScopeControl";
import { loadRankTrackerCostContext } from "@/components/keywords/rank-tracker-cost-context";
import { RankTrackerFeatureBoundary } from "@/components/rank-tracker/RankTrackerFeatureBoundary";
import { renderRankTrackerFreeCheckExtension } from "@/components/rank-tracker/RankTrackerFreeCheckExtension";
import { PersonalViewScopeNotice } from "@/components/saved-views/PersonalViewScopeNotice";
import { PageContent } from "@/components/shell/PageContent";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { PREFERENCE_COOKIES, parsePreferences } from "@/lib/account/preferences-shared";
import { updateKeyword } from "@/lib/actions/keyword";
import {
  bulkClearTargetUrls,
  bulkDeleteKeywords,
  bulkSetTargetUrl,
  bulkTagKeywords,
} from "@/lib/actions/keyword-bulk";
import { importTopQueries } from "@/lib/actions/keyword-suggest";
import { getFirstCheckRunPlan } from "@/lib/actions/rank-check-preview";
import { runCheckNow } from "@/lib/actions/rankCheck";
import { deleteSavedView } from "@/lib/actions/saved-views";
import { createKeywordSavedView } from "@/lib/actions/saved-views-typed";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { addKeywords } from "@/lib/capacity/client-actions";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { readMonitoringAccountBlocks } from "@/lib/integrations/provider-recovery/monitoring";
import { getFilterChips } from "@/lib/keywords/keyword-filter-model";
import { DEFAULT_LENS_DEVICE } from "@/lib/keywords/lens-model";
import { parseRankTrackerAction } from "@/lib/keywords/rank-tracker-command";
import { rankTrackerNavigationHref } from "@/lib/keywords/rank-tracker-navigation";
import { keywordSavedViewConfig } from "@/lib/keywords/saved-view-model";
import { keywordViewLegacyScope } from "@/lib/keywords/saved-view-v2-model";
import { resolveLegacyMarketRef } from "@/lib/markets/market-context";
import { LEGACY_MARKET_PARAM, legacyMarketDestination } from "@/lib/markets/market-routes";
import { requireReadableProject, resolveProjectAccess } from "@/lib/queries/_auth";
import { isProviderConnected } from "@/lib/queries/integrations";
import { getKeywordDefaultMarket, getKeywordTagSuggestions } from "@/lib/queries/keywords";
import { getProjectMarkets } from "@/lib/queries/project-markets";
import { getProjectOverviewSnapshot } from "@/lib/queries/projects-overview";
import { loadRankTrackerCompetitorCompareData } from "@/lib/queries/rank-tracker-competitor-compare";
import { getRankTrackerListPositionHistory } from "@/lib/queries/rank-tracker-position-history";
import { savedKeywordCount } from "@/lib/queries/saved-keywords";
import { appPath } from "@/lib/routing/app-path";
import { cookies } from "next/headers";
import { permanentRedirect, redirect } from "next/navigation";
import {
  rankTrackerLegacyRunsDestination as legacyRunsDestination,
  loadRankTrackerPageList,
  rankTrackerParamValue as paramValue,
  resolveRankTrackerPageQuery,
  resolveRankTrackerReturnHref,
  rankTrackerUrlSearchParams as urlSearchParams,
} from "./rank-tracker-page-data";
import { SavedTab } from "./rank-tracker-saved-tab";

type KeywordsPageProps = {
  // `market` is present only when this page is reached through the market route, which is how
  // the legacy lens below knows not to undo the segment.
  params: Promise<{ market?: string; project: string }>;
  rankTrackerPath?: string;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
  marketLocationKey?: string;
};

export default async function KeywordsPage({
  marketLocationKey,
  params: routeParams,
  rankTrackerPath: routeRankTrackerPath,
  searchParams,
}: Readonly<KeywordsPageProps>) {
  const { market, project } = await routeParams;
  const { projectId, publicId } = await resolveProjectAccess(project);
  const params = await searchParams;
  const tab = paramValue(params?.tab);
  if (params && (tab === "checks" || tab === "runs")) {
    redirect(legacyRunsDestination(publicId, params));
  }
  // `?market=` predates the segment and meant a within-page lens. Promote it to the level it
  // always described, once, and only from the project route it was minted on.
  if (!market && params && LEGACY_MARKET_PARAM in params) {
    const legacyDestination = legacyMarketDestination({
      marketRef: await resolveLegacyMarketRef(projectId, paramValue(params[LEGACY_MARKET_PARAM])),
      projectRef: publicId,
      search: urlSearchParams(params),
    });
    if (legacyDestination) {
      permanentRedirect(legacyDestination);
    }
  }
  if (tab === "saved") {
    return SavedTab({ projectRef: publicId });
  }
  const openAddDrawer = paramValue(params?.add) === "1";
  const addReturnHref = openAddDrawer
    ? resolveRankTrackerReturnHref(publicId, paramValue(params?.returnTo))
    : null;
  // A notification links to one run. The value is echoed into the page, so it is narrowed here:
  // anything that is not a rank-check run id names no run and gets no status row.
  const runParam = paramValue(params?.run);
  const deepLinkRunId = runParam && isPublicIdOfType(runParam, "rcr") ? runParam : null;
  const requestedAction = parseRankTrackerAction(paramValue(params?.action));
  const {
    activeView,
    malformedDevice,
    status,
    explicitGrouping,
    personalPreferences,
    query: requestedQuery,
    staleView,
    activeMarketCount,
  } = await resolveRankTrackerPageQuery(publicId, params ?? {});
  if (status !== "ready")
    return (
      <PageContent>
        <PersonalViewScopeNotice
          status={status}
          href={`${routeRankTrackerPath ?? appPath(publicId, "rank-tracker")}?view=`}
        />
      </PageContent>
    );
  const scopedQuery = marketLocationKey
    ? {
        ...requestedQuery,
        lens: { ...requestedQuery.lens, locationId: marketLocationKey },
      }
    : requestedQuery;
  const [
    list,
    savedViews,
    readable,
    costContext,
    tagSuggestions,
    keywordDefaults,
    savedCount,
    projectMarkets,
    preferenceCookies,
    searchConsoleConnected,
    monitoringAccountBlocks,
    overviewSnapshot,
    runtime,
  ] = await Promise.all([
    loadRankTrackerPageList(publicId, scopedQuery, activeMarketCount, { explicitGrouping }),
    Promise.resolve(
      personalPreferences.views.flatMap((view) =>
        view.config.surface === "keywords"
          ? [{ ...view, surface: "keywords" as const, config: keywordViewLegacyScope(view.config) }]
          : [],
      ),
    ),
    requireReadableProject(publicId),
    loadRankTrackerCostContext(publicId),
    getKeywordTagSuggestions(publicId),
    getKeywordDefaultMarket(publicId),
    savedKeywordCount(publicId),
    getProjectMarkets(publicId, { includeRankStats: false }),
    cookies(),
    isProviderConnected(publicId, "gsc"),
    readMonitoringAccountBlocks(projectId),
    getProjectOverviewSnapshot(publicId).catch(() => null),
    resolveRegionalDocumentLocale(),
  ]);
  const freeCheckOverflowBanner = await renderRankTrackerFreeCheckExtension({
    locale: runtime.locale,
    projectRef: publicId,
  });
  if (
    malformedDevice ||
    staleView ||
    scopedQuery.lens.device !== list.query.lens.device ||
    scopedQuery.lens.locationId !== list.query.lens.locationId ||
    scopedQuery.page !== list.page
  ) {
    redirect(
      rankTrackerNavigationHref({
        basePath: routeRankTrackerPath ?? appPath(publicId, "rank-tracker"),
        current: urlSearchParams(params ?? {}),
        present: ["page"],
        query: {
          ...list.query,
          page: list.page,
          savedViewId: staleView ? null : list.query.savedViewId,
        },
      }),
    );
  }
  const query = list.query;
  const reportView = query.reportScope?.view ?? "general";
  const isFiltered =
    query.search.trim().length > 0 ||
    getFilterChips(query.filters).length > 0 ||
    query.lens.device !== DEFAULT_LENS_DEVICE ||
    Boolean(!marketLocationKey && query.lens.locationId);
  const gridRows = list.mode === "grouped-server" ? list.groups : list.rows;
  const requestedCompare = paramValue(params?.compare) ?? null;
  const [positionHistory, compareData] =
    reportView === "general"
      ? await Promise.all([
          getRankTrackerListPositionHistory(projectId, list),
          loadRankTrackerCompetitorCompareData(projectId, gridRows, requestedCompare),
        ])
      : [[], { competitors: [], comparison: null }];
  const { density } = parsePreferences({
    density: preferenceCookies.get(PREFERENCE_COOKIES.density)?.value,
  });
  const gridKey = `${JSON.stringify(query.reportScope)}:${requestedCompare ?? ""}:${personalPreferences.scopeKey}:${personalPreferences.preference.revision}:${list.mode}:${activeView?.id ?? "all-keywords"}:${query.page}:${query.pageSize}:${query.search}:${query.sort.field}:${query.sort.direction}:${JSON.stringify(query.filters)}:${query.lens.device}:${query.lens.locationId ?? "all"}`;
  const role = getProjectRole(readable.actor, readable.project.id);
  const deletableSavedViewIds = savedViews.filter((view) => view.canDelete).map((view) => view.id);
  return (
    <PageContent>
      <div className="grid min-w-0 gap-4">
        <RankTrackerFeatureBoundary>
          <section className="grid min-w-0 gap-4">
            <KeywordPresentationDraftProvider
              key={`${personalPreferences.scopeKey}:${personalPreferences.preference.revision}:${activeView?.id ?? "general"}`}
              initial={personalPreferences.presentation}
            >
              <KeywordsGrid
                local={list.local}
                aiOverview={list.aiOverview}
                competitorCompareOptions={compareData.competitors}
                competitorComparison={compareData.comparison}
                savedCount={savedCount}
                reportControls={
                  <>
                    {freeCheckOverflowBanner}
                    <MonitoringAccountBlocks
                      blocks={monitoringAccountBlocks}
                      projectRef={publicId}
                    />
                    <RankTrackerReportScopeControl
                      query={query}
                      basePath={routeRankTrackerPath ?? appPath(publicId, "rank-tracker")}
                      local={list.local}
                      localSetupHref={appPath(publicId, "settings", "business-locations")}
                    />
                  </>
                }
                personalPreferences={personalPreferences}
                activeViewId={activeView?.id ?? null}
                addKeywordsAction={addKeywords}
                bulkClearTargetAction={bulkClearTargetUrls}
                bulkDeleteAction={bulkDeleteKeywords}
                bulkSetTargetAction={bulkSetTargetUrl}
                bulkTagAction={bulkTagKeywords}
                canCreateKeyword={canProjectAction(role, "create", "keyword")}
                canDeleteKeyword={canProjectAction(role, "delete", "keyword")}
                canManageProviders={canProjectAction(role, "manage", "provider_connection")}
                canUpdateKeyword={canProjectAction(role, "update", "keyword")}
                createSavedViewAction={
                  canProjectAction(role, "create", "saved_view")
                    ? createKeywordSavedView
                    : undefined
                }
                costContext={costContext}
                deepLinkRunId={deepLinkRunId}
                filtered={isFiltered}
                positionHistory={positionHistory}
                summary={
                  reportView === "general"
                    ? (list.summary ?? overviewSnapshot?.tracked)
                    : list.summary
                }
                deletableSavedViewIds={deletableSavedViewIds}
                deleteSavedViewAction={
                  deletableSavedViewIds.length > 0 ? deleteSavedView : undefined
                }
                getFirstCheckRunPlanAction={getFirstCheckRunPlan}
                initialAction={requestedAction}
                initialAddOpen={openAddDrawer}
                addReturnHref={addReturnHref}
                initialViewConfig={keywordSavedViewConfig(query)}
                importTopQueriesAction={importTopQueries}
                initialDensity={density}
                key={gridKey}
                keywordDefaults={keywordDefaults}
                lens={query.lens}
                providerConnected={Boolean(costContext.providerId)}
                projectId={readable.project.publicId}
                projectMarkets={projectMarkets}
                searchConsoleConnected={searchConsoleConnected}
                runCheckNowAction={runCheckNow}
                rows={list.mode === "grouped-server" ? list.groups : list.rows}
                viewDevices={list.viewDevices}
                savedViews={savedViews}
                tagSuggestions={tagSuggestions}
                facets={list.facets}
                locations={list.locations}
                matchedGroupCount={
                  list.mode === "grouped-server" ? list.matchedGroupCount : undefined
                }
                matchedTargetCount={list.matchedTargetCount}
                page={list.page}
                pageCount={list.pageCount}
                pageSize={list.pageSize}
                query={query}
                totalCount={list.totalCount}
                updateKeywordAction={updateKeyword}
              />
            </KeywordPresentationDraftProvider>
          </section>
        </RankTrackerFeatureBoundary>
      </div>
    </PageContent>
  );
}
