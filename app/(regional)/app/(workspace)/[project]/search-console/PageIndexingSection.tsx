import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { PageIndexingTab } from "@/components/search-insights/page-indexing/PageIndexingTab";
import { PlatformIndexingUnavailable } from "@/components/search-insights/page-indexing/PlatformIndexingUnavailable";
import { SearchConsoleSitemapsTab } from "@/components/search-insights/page-indexing/SearchConsoleSitemapsTab";
import { SearchConsoleTabs } from "@/components/search-insights/page-indexing/SearchConsoleTabs";
import { SearchConsoleIndexingLoading } from "@/components/search-insights/SearchConsoleDestinationSkeletons";
import { PageContent } from "@/components/shell/PageContent";
import {
  exportNotIndexedUrls,
  inspectPageIndexingUrls,
  loadPageIndexingDetail,
  loadPageIndexingUrls,
  readPageIndexingSitemaps,
} from "@/lib/actions/page-indexing";
import { searchConsolePath } from "@/lib/routing/app-path";
import {
  type SearchConsoleTabId,
  searchConsolePreservedQuery,
  searchConsoleTab,
  searchConsoleTabHref,
} from "@/lib/search-index/ui-model";
import { loadPageIndexing, loadSearchConsoleNavigation } from "@/lib/search-index/ui-queries";
import { type ComponentProps, type ReactNode, Suspense, use } from "react";

type SearchConsoleQuery = Record<string, string | string[] | undefined>;
type FeatureMessagesProps = ComponentProps<typeof FeatureMessagesProvider>;

export async function SearchConsoleNavigation({
  projectId,
  query,
}: Readonly<{ projectId: string; query: SearchConsoleQuery }>) {
  const navigation = await loadSearchConsoleNavigation(projectId);
  return (
    <SearchConsoleTabs
      active={searchConsoleTab(query.tab)}
      base={searchConsolePath(projectId)}
      query={searchConsolePreservedQuery(query)}
      {...navigation}
    />
  );
}

export function PageIndexingView({
  loadingLabel,
  messages,
  navigation,
  projectId,
  query,
  runtime,
  tab,
}: Readonly<{
  loadingLabel: string;
  messages: FeatureMessagesProps["messages"];
  navigation: ReactNode;
  projectId: string;
  query: SearchConsoleQuery;
  runtime: { locale: FeatureMessagesProps["locale"]; timeZone: FeatureMessagesProps["timeZone"] };
  tab: Exclude<SearchConsoleTabId, "ai-search" | "performance">;
}>) {
  const aiSearchHref = searchConsoleTabHref(
    searchConsolePath(projectId),
    searchConsolePreservedQuery(query),
    "ai-search",
  );
  const indexing = loadPageIndexing(projectId);
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent className="flex flex-col gap-4" variant="analytics">
        {navigation}
        <Suspense fallback={<SearchConsoleIndexingLoading ariaLabel={loadingLabel} tab={tab} />}>
          <WebsiteIndexingSection
            aiSearchHref={aiSearchHref}
            indexing={indexing}
            projectId={projectId}
            tab={tab}
          />
        </Suspense>
      </PageContent>
    </FeatureMessagesProvider>
  );
}

function WebsiteIndexingSection({
  aiSearchHref,
  indexing,
  projectId,
  tab,
}: Readonly<{
  aiSearchHref: string;
  indexing: ReturnType<typeof loadPageIndexing>;
  projectId: string;
  tab: "page-indexing" | "sitemaps";
}>) {
  const { data, canInspect, platformUnavailable } = use(indexing);
  if (platformUnavailable) return <PlatformIndexingUnavailable aiSearchHref={aiSearchHref} />;
  if (tab === "sitemaps") {
    return (
      <SearchConsoleSitemapsTab
        data={data}
        projectId={projectId}
        readSitemapsAction={readPageIndexingSitemaps}
      />
    );
  }
  return (
    <PageIndexingTab
      data={data}
      canInspect={canInspect}
      projectId={projectId}
      inspectAction={inspectPageIndexingUrls}
      loadDetailAction={loadPageIndexingDetail}
      loadUrlsAction={loadPageIndexingUrls}
      exportAction={exportNotIndexedUrls}
    />
  );
}
