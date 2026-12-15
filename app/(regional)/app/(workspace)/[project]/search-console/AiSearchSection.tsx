import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { AiSearchWorkspace } from "@/components/search-insights/ai-search/AiSearchWorkspace";
import {
  type AddKeywordsMatrixAction,
  SearchInsightsDrawerHost,
} from "@/components/search-insights/drawers/SearchInsightsDrawerHost";
import { SearchConsoleAiSearchLoading } from "@/components/search-insights/SearchConsoleDestinationSkeletons";
import { SearchInsightsOauthReturn } from "@/components/search-insights/SearchInsightsOauthReturn";
import { SearchInsightsPropertyPicker } from "@/components/search-insights/SearchInsightsPropertyPicker";
import { PageContent } from "@/components/shell/PageContent";
import { InlineCallout } from "@/components/ui/InlineCallout";
import {
  cancelGooglePropertySelection,
  completeGooglePropertySelection,
  disconnectGoogleSearchConsole,
} from "@/lib/actions/providers";
import {
  loadSearchInsightsProperties,
  selectSearchInsightsProperty,
} from "@/lib/actions/search-insights";
import { loadAiSearchBreakdown } from "@/lib/actions/search-insights-ai";
import {
  loadAiSearchPageDetail,
  loadSearchInsightsBandList,
  loadSearchInsightsOverlapList,
  loadSearchInsightsQueryDetail,
  loadSearchInsightsTrackDialog,
} from "@/lib/actions/search-insights-drawers";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { requireReadableProject } from "@/lib/queries/_auth";
import { searchConsolePath } from "@/lib/routing/app-path";
import { searchConsolePreservedQuery, searchConsoleTabHref } from "@/lib/search-index/ui-model";
import { AI_SEARCH_PAGE_ROWS, getAiSearchOverview } from "@/lib/search-insights/queries/ai-search";
import { aiSearchPeriod, aiSearchSurface } from "@/lib/search-insights/queries/ai-search-model";
import { loadSearchInsightsScope } from "@/lib/search-insights/queries/context";
import { searchInsightsProperty } from "@/lib/search-insights/queries/context-model";
import { resolveSearchInsightsOauthReturn } from "@/lib/search-insights/queries/oauth-return";
import { loadSearchSyncPreflightPlan } from "@/lib/settings/search-sync-metrics";
import { type ComponentProps, type ReactNode, Suspense } from "react";

type SearchConsoleQuery = Record<string, string | string[] | undefined>;
type FeatureMessagesProps = ComponentProps<typeof FeatureMessagesProvider>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function AiSearchView({
  addKeywordsAction,
  loadingLabel,
  messages,
  navigation,
  projectId,
  query,
  runtime,
}: Readonly<{
  addKeywordsAction: AddKeywordsMatrixAction;
  loadingLabel: string;
  messages: FeatureMessagesProps["messages"];
  navigation: ReactNode;
  projectId: string;
  query: SearchConsoleQuery;
  runtime: { locale: FeatureMessagesProps["locale"]; timeZone: FeatureMessagesProps["timeZone"] };
}>) {
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent className="flex flex-col gap-4" variant="analytics">
        {navigation}
        <Suspense
          fallback={
            <SearchConsoleAiSearchLoading
              ariaLabel={loadingLabel}
              surface={aiSearchSurface(first(query.surface))}
            />
          }
        >
          <AiSearchSection
            addKeywordsAction={addKeywordsAction}
            projectId={projectId}
            query={query}
          />
        </Suspense>
      </PageContent>
    </FeatureMessagesProvider>
  );
}

/**
 * Reads stored generative AI rows only. The property comes from the same authorized scope as
 * Performance, so an archived property shows its stored days and never borrows live numbers.
 */
async function AiSearchSection({
  addKeywordsAction,
  projectId,
  query,
}: Readonly<{
  addKeywordsAction: AddKeywordsMatrixAction;
  projectId: string;
  query: SearchConsoleQuery;
}>) {
  const days = aiSearchPeriod(query.period);
  const surface = aiSearchSurface(query.surface);
  const [scope, oauth, syncPlan, readable] = await Promise.all([
    loadSearchInsightsScope(projectId, { property: first(query.property) }),
    resolveSearchInsightsOauthReturn(projectId, {
      google: first(query.google),
      provider: first(query.provider),
      reason: first(query.reason),
    }),
    loadSearchSyncPreflightPlan(projectId),
    requireReadableProject(projectId),
  ]);
  const base = searchConsolePath(projectId);
  const preserved = searchConsolePreservedQuery(query);
  if (oauth.provider === "gsc" && oauth.setup) {
    return (
      <div className="flex min-h-[calc(100dvh-18rem)] items-center justify-center">
        <SearchInsightsOauthReturn
          cancelAction={cancelGooglePropertySelection}
          completeAction={completeGooglePropertySelection}
          disconnectAction={disconnectGoogleSearchConsole}
          projectId={projectId}
          returnPath={searchConsoleTabHref(base, preserved, "ai-search")}
          setup={oauth.setup}
          syncPlan={syncPlan}
        />
      </div>
    );
  }
  const overview = scope.property
    ? await getAiSearchOverview({
        days,
        projectId: scope.projectId,
        property: scope.property,
        searchType: surface,
      })
    : null;
  const property = scope.property ? searchInsightsProperty(scope.property) : null;
  const workspace = (
    <AiSearchWorkspace
      base={base}
      days={days}
      hasActiveProperty={Boolean(scope.connection.property)}
      loadAction={loadAiSearchBreakdown}
      overview={overview}
      pageLimit={AI_SEARCH_PAGE_ROWS}
      performanceHref={searchConsoleTabHref(base, preserved, "performance")}
      projectId={projectId}
      property={property ? { label: property.displayName, value: property.value } : null}
      propertyPicker={
        property || scope.connection.property ? (
          <SearchInsightsPropertyPicker
            key={scope.connection.property?.value}
            connection={scope.connection}
            loadPropertiesAction={loadSearchInsightsProperties}
            projectDomain={scope.projectDomain}
            projectId={projectId}
            selectPropertyAction={selectSearchInsightsProperty}
            syncPlan={syncPlan}
            viewedProperty={property}
          />
        ) : null
      }
      query={preserved}
      surface={surface}
      view={scope.view}
    />
  );
  const role = getProjectRole(readable.actor, readable.project.id);
  return (
    <>
      {oauth.provider === "gsc" && oauth.error ? (
        <InlineCallout tint="yellow">{oauth.error}</InlineCallout>
      ) : null}
      {scope.property && overview?.status === "ready" ? (
        <SearchInsightsDrawerHost
          key={`${projectId}:${scope.property}:${days}:${surface}`}
          addKeywordsAction={addKeywordsAction}
          canCreateKeyword={canProjectAction(role, "create", "keyword")}
          loadBandListAction={loadSearchInsightsBandList}
          loadOverlapListAction={loadSearchInsightsOverlapList}
          loadPageDetailAction={loadAiSearchPageDetail.bind(null, surface)}
          loadQueryDetailAction={loadSearchInsightsQueryDetail}
          loadTrackDialogAction={loadSearchInsightsTrackDialog}
          period={String(days)}
          projectId={projectId}
          property={scope.property}
        >
          {workspace}
        </SearchInsightsDrawerHost>
      ) : (
        workspace
      )}
    </>
  );
}
