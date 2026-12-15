"use client";

import { PageContent } from "@/components/shell/PageContent";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import { revealTab, TabStrip } from "@/components/ui/Tabs";
import {
  SEARCH_CONSOLE_TAB_ORDER,
  type SearchConsoleTabId,
  searchConsoleTab,
} from "@/lib/search-index/ui-model";
import { FIRST_VIEW_ROWS } from "@/lib/search-insights/constants";
import { aiSearchSurface } from "@/lib/search-insights/queries/ai-search-model";
import { cn } from "@/lib/ui/cn";
import { useSearchParams } from "next/navigation";
import {
  SearchConsoleAiSearchLoading,
  SearchConsoleIndexingLoading,
} from "./SearchConsoleDestinationSkeletons";
import { SearchInsightsClicksChartSkeletonCard } from "./SearchInsightsClicksChart";
import {
  SearchInsightsGa4Skeleton,
  SearchInsightsHiddenSessionsSkeleton,
} from "./SearchInsightsGa4Skeleton";
import { SearchInsightsSignalChips } from "./SearchInsightsSignalChips";
import { SearchInsightsTableLoading } from "./SearchInsightsTableLoading";
import {
  type SearchInsightsGa4CardSkeletonSpec,
  type SearchInsightsPagesSkeletonVariant,
  searchInsightsKpiGridClassName,
} from "./search-insights-skeleton-layout";
import { moduleTablesLayout } from "./search-insights-table-columns";

const BAR = "motion-safe:animate-pulse rounded-control bg-bg-sunken";

export function SearchInsightsContextLoading() {
  return (
    <section className="overflow-hidden rounded-card border border-border bg-bg-elev">
      <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5">
        <div className={cn(BAR, "h-[34px] w-72 max-w-full")} />
        <div className={cn(BAR, "h-[34px] w-48 max-w-full")} />
        <div className={cn(BAR, "h-[34px] w-60 max-w-full")} />
        <div className={cn(BAR, "h-[34px] w-48 lg:ml-auto")} />
        <div className={cn(BAR, "h-[34px] w-24")} />
        <div className={cn(BAR, "h-[34px] w-28")} />
      </div>
      <SearchInsightsTrustStripLoading />
    </section>
  );
}

export function SearchInsightsTrustStripLoading() {
  return (
    <div aria-hidden className="grid grid-cols-1 border-t border-border bg-bg-elev xl:grid-cols-3">
      {[0, 1, 2].map((cell) => (
        <div
          className={cn(
            "flex flex-col gap-1.5 px-4 py-3",
            cell > 0 && "border-t border-border xl:border-l xl:border-t-0",
          )}
          key={cell}
        >
          <div className={cn(BAR, "h-[1lh] w-20 text-ui-micro")} />
          <div className={cn(BAR, "h-[1lh] w-56 max-w-full text-ui-body")} />
          <div className="mt-auto pt-2 text-ui-caption">
            <div className={cn(BAR, "w-64 max-w-full", cell === 1 ? "h-[2lh]" : "h-[1lh]")} />
          </div>
          {cell === 0 ? (
            <div className="pt-2 text-ui-caption">
              <div className={cn(BAR, "h-[1lh] w-48 max-w-full")} />
            </div>
          ) : null}
        </div>
      ))}
      <div className="col-span-full border-t border-border px-4 py-2.5">
        <div className="flex items-center justify-between gap-3 pt-2 text-ui-caption">
          <div className="grid">
            <div className={cn(BAR, "h-[1lh] w-24 text-[12px]")} />
            <div className={cn(BAR, "h-[1lh] w-40 text-[11px]")} />
          </div>
          <div className={cn(BAR, "h-7 w-24")} />
        </div>
      </div>
    </div>
  );
}

export function SearchInsightsBodyLoading({
  ariaLabel,
  ga4Card: ga4CardSpec = { kind: "none" },
  kpiCount = 4,
  nested = false,
  pagesEmptyReason = "noTraffic",
  pagesRows = FIRST_VIEW_ROWS,
  pagesVariant = "search",
  projectId,
  queryEmptyReason = "noTraffic",
  queryRows = FIRST_VIEW_ROWS,
  showClicksChart = false,
  showConversionsCard = false,
  showHiddenSessionsNote = false,
  showPagesLens = false,
}: Readonly<{
  ariaLabel: string;
  ga4Card?: SearchInsightsGa4CardSkeletonSpec;
  kpiCount?: 4 | 5 | 6;
  nested?: boolean;
  pagesEmptyReason?: "noTraffic" | "waitingForDays";
  pagesRows?: number;
  pagesVariant?: SearchInsightsPagesSkeletonVariant;
  projectId?: string;
  queryEmptyReason?: "noTraffic" | "waitingForDays";
  queryRows?: number;
  showClicksChart?: boolean;
  showConversionsCard?: boolean;
  showHiddenSessionsNote?: boolean;
  showPagesLens?: boolean;
}>) {
  const kpiCards = Array.from({ length: kpiCount }, (_, index) => index);
  const ga4Card =
    ga4CardSpec.kind !== "none" ? (
      <SearchInsightsGa4Skeleton card={ga4CardSpec} projectId={projectId} />
    ) : null;
  const conversionsCard = showConversionsCard ? (
    <div
      className="flex flex-col gap-3 rounded-card border border-border bg-bg-elev p-4"
      data-search-insights-conversions-card-skeleton=""
    >
      <div className={cn(BAR, "h-[1lh] w-40 text-ui-section")} />
      <div className={cn(BAR, "h-[1lh] w-64 max-w-full text-ui-caption")} />
    </div>
  ) : null;
  const section = (
    <section
      aria-busy={nested ? undefined : "true"}
      aria-label={ariaLabel}
      className="flex flex-col gap-2.5"
    >
      <div
        aria-hidden={nested ? undefined : "true"}
        className="flex flex-col gap-2.5"
        inert={nested ? undefined : true}
      >
        <div className={searchInsightsKpiGridClassName(kpiCount)} data-search-insights-kpi-grid="">
          {kpiCards.map((card) => (
            <div
              className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border bg-bg-elev px-4 pb-4 pt-3.5"
              key={card}
            >
              <div className="flex items-center gap-2">
                <div className={cn(BAR, "h-[1lh] w-24 text-ui-micro")} />
                <div className={cn(BAR, "h-[calc(1lh+2px)] w-8 rounded-full text-ui-micro")} />
              </div>
              <div className={cn(BAR, "h-[1lh] w-20 text-ui-h1")} />
              <div className={cn(BAR, "h-[1lh] w-16 text-ui-caption")} />
              <div className={cn(BAR, "h-[1lh] w-24 text-ui-micro")} />
            </div>
          ))}
        </div>
        {showHiddenSessionsNote ? <SearchInsightsHiddenSessionsSkeleton /> : null}
        {showClicksChart ? <SearchInsightsClicksChartSkeletonCard /> : null}
        <SearchInsightsSignalChips
          conversionsCard={conversionsCard}
          decorative
          ga4Card={ga4Card}
          namedQueryCount={0}
          state="pending"
        />
        {/* The layout the cards arrive into, so the space this reserves is the space they take. */}
        <div className={moduleTablesLayout}>
          <SearchInsightsTableLoading emptyReason={queryEmptyReason} rows={queryRows} />
          <SearchInsightsTableLoading
            emptyReason={pagesEmptyReason}
            pages
            rows={pagesRows}
            showPagesLens={showPagesLens}
            variant={pagesVariant}
          />
        </div>
      </div>
    </section>
  );

  if (nested) return section;

  return (
    <div className="min-w-0">
      <LoadingStatus text={ariaLabel} />
      {section}
    </div>
  );
}

const SEARCH_INSIGHTS_TAB_LAYOUT: Record<
  SearchConsoleTabId,
  { badges?: readonly string[]; width: string }
> = {
  performance: { width: "w-20" },
  "ai-search": { badges: ["w-8"], width: "w-16" },
  "page-indexing": { badges: ["w-9"], width: "w-24" },
  sitemaps: { width: "w-16" },
};

const SEARCH_INSIGHTS_TABS = SEARCH_CONSOLE_TAB_ORDER.map((id) => ({
  id,
  ...SEARCH_INSIGHTS_TAB_LAYOUT[id],
}));

export function SearchConsoleTabsLoading({
  activeTab = "performance",
  standalone = false,
}: Readonly<{ activeTab?: SearchConsoleTabId; standalone?: boolean }>) {
  return (
    <div
      aria-hidden={standalone ? "true" : undefined}
      className="min-w-0"
      inert={standalone ? true : undefined}
    >
      <TabStrip bordered inert>
        <div className="flex w-max gap-1" data-search-insights-loading-tabs="">
          {SEARCH_INSIGHTS_TABS.map(({ badges, id, width }) => (
            <div
              key={id}
              ref={id === activeTab ? revealTab : undefined}
              className={cn(
                "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-[9px]",
                id === activeTab ? "border-accent" : "border-transparent",
              )}
              data-active={id === activeTab ? "true" : undefined}
              data-search-console-loading-tab={id}
            >
              <div className={cn(BAR, "h-[1lh] text-[13.5px]", width)} />
              {badges?.map((badgeWidth, index) => (
                <div className={cn(BAR, "h-4.5 rounded-full", badgeWidth)} key={index} />
              ))}
            </div>
          ))}
        </div>
      </TabStrip>
    </div>
  );
}

export function SearchInsightsPageLoading({
  bodyAriaLabel,
  pageAriaLabel,
}: Readonly<{ bodyAriaLabel: string; pageAriaLabel: string }>) {
  const searchParams = useSearchParams();
  const activeTab = searchConsoleTab(searchParams?.get("tab") ?? undefined);
  const surface = aiSearchSurface(searchParams?.get("surface") ?? undefined);
  return (
    <PageContent className="flex flex-col gap-4" variant="analytics">
      <LoadingStatus text={pageAriaLabel} />
      <section aria-busy="true" aria-label={pageAriaLabel} className="flex min-w-0 flex-col gap-4">
        <div aria-hidden="true" className="flex min-w-0 flex-col gap-4" inert>
          <SearchConsoleTabsLoading activeTab={activeTab} />
          {activeTab === "page-indexing" || activeTab === "sitemaps" ? (
            <SearchConsoleIndexingLoading ariaLabel={bodyAriaLabel} nested tab={activeTab} />
          ) : activeTab === "ai-search" ? (
            <SearchConsoleAiSearchLoading ariaLabel={bodyAriaLabel} nested surface={surface} />
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <SearchInsightsContextLoading />
              <SearchInsightsBodyLoading ariaLabel={bodyAriaLabel} nested />
            </div>
          )}
        </div>
      </section>
    </PageContent>
  );
}
