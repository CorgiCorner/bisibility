"use client";

import { Card } from "@/components/ui/Card";
import { SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import type { SearchInsightsAiSearchType } from "@/lib/search-insights/constants";
import { cn } from "@/lib/ui/cn";
import type { ReactNode } from "react";
import {
  aiSearchKpiGridClassName,
  aiSearchPagesColumnSpecs,
  INDEXING_GROUP_TILES_GRID_CLASS,
  INDEXING_REASONS_COLUMN_SPECS,
  INDEXING_SITEMAPS_COLUMN_SPECS,
} from "./search-insights-skeleton-layout";

const BAR = "motion-safe:animate-pulse rounded-control bg-bg-sunken";

function DestinationShell({
  ariaLabel,
  children,
  gapClassName = "gap-3",
  nested,
  view,
}: Readonly<{
  ariaLabel: string;
  children: ReactNode;
  gapClassName?: string;
  nested: boolean;
  view: string;
}>) {
  const section = (
    <section
      aria-busy={nested ? undefined : "true"}
      aria-label={ariaLabel}
      className={cn("flex min-w-0 flex-col", gapClassName)}
      data-search-console-loading-view={view}
    >
      <div
        aria-hidden={nested ? undefined : "true"}
        className={cn("flex min-w-0 flex-col", gapClassName)}
        inert={nested ? undefined : true}
      >
        {children}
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

export function SearchConsoleIndexingLoading({
  ariaLabel,
  nested = false,
  tab,
}: Readonly<{ ariaLabel: string; nested?: boolean; tab: "page-indexing" | "sitemaps" }>) {
  if (tab === "sitemaps") {
    return (
      <DestinationShell ariaLabel={ariaLabel} nested={nested} view="sitemaps">
        <Card className="overflow-hidden p-0" size="md">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-3.5">
            <div className="min-w-0 space-y-1">
              <div className={cn(BAR, "h-[1lh] w-28 text-ui-body-relaxed")} />
              <div className={cn(BAR, "h-[1lh] w-64 max-w-full text-ui-caption")} />
            </div>
            <div className={cn(BAR, "h-[30px] w-28 shrink-0")} />
          </div>
          <SkeletonTableFrame
            bordered={false}
            columnSpecs={INDEXING_SITEMAPS_COLUMN_SPECS}
            density="compact"
            headerTopBorder
            rows={5}
          />
        </Card>
      </DestinationShell>
    );
  }

  return (
    <DestinationShell ariaLabel={ariaLabel} nested={nested} view="page-indexing">
      <div className={cn(BAR, "h-[1lh] w-72 max-w-full text-ui-body")} />
      <Card className="flex flex-col gap-2" data-indexing-progress-skeleton="" size="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className={cn(BAR, "h-[1lh] w-48 max-w-full text-ui-body")} />
          <div className={cn(BAR, "h-8.5 w-24 shrink-0")} />
        </div>
        <div className={cn(BAR, "h-1.5 w-full rounded-full")} />
        <div className={cn(BAR, "h-[1lh] w-64 max-w-full text-ui-caption")} />
        <div className={cn(BAR, "h-[1lh] w-72 max-w-full text-ui-caption")} />
      </Card>
      <div className={INDEXING_GROUP_TILES_GRID_CLASS} data-indexing-group-tiles-skeleton="">
        {[0, 1, 2, 3].map((tile) => (
          <div
            className="flex min-w-0 flex-col gap-1 rounded-card border border-border bg-bg-elev p-3"
            key={tile}
          >
            <div className={cn(BAR, "h-[1lh] w-24 text-ui-micro")} />
            <div className={cn(BAR, "h-[1lh] w-14 text-ui-body")} />
            <div className={cn(BAR, "h-[1lh] w-28 text-ui-micro")} />
          </div>
        ))}
      </div>
      <Card className="overflow-hidden p-0" data-indexing-reasons-skeleton="" size="md">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-3.5">
          <div className="min-w-0 space-y-1">
            <div className={cn(BAR, "h-[1lh] w-36 text-ui-body-relaxed")} />
            <div className={cn(BAR, "h-[1lh] w-56 max-w-full text-ui-caption")} />
          </div>
          <div className={cn(BAR, "h-8.5 w-24 shrink-0")} />
        </div>
        <SkeletonTableFrame
          bordered={false}
          columnSpecs={INDEXING_REASONS_COLUMN_SPECS}
          density="compact"
          headerTopBorder
          rows={4}
        />
      </Card>
      <div className="rounded-card border border-border bg-bg-elev px-4 py-4">
        <div className={cn(BAR, "h-[1lh] w-40 text-ui-body-relaxed")} />
      </div>
    </DestinationShell>
  );
}

export function SearchConsoleAiSearchLoading({
  ariaLabel,
  nested = false,
  surface = "web",
}: Readonly<{
  ariaLabel: string;
  nested?: boolean;
  surface?: SearchInsightsAiSearchType;
}>) {
  const isWeb = surface === "web";
  const tileCount = isWeb ? [0, 1, 2, 3] : [0, 1, 2];
  return (
    <DestinationShell ariaLabel={ariaLabel} gapClassName="gap-4" nested={nested} view="ai-search">
      <section className="flex flex-wrap items-center gap-2.5 rounded-card border border-border bg-bg-elev px-3 py-2.5">
        <div className={cn(BAR, "h-[34px] w-72 max-w-full")} />
        <div className={cn(BAR, "h-[34px] w-48 max-w-full")} />
        <div className={cn(BAR, "h-[1lh] w-40 text-ui-caption")} />
      </section>
      <div
        className="flex flex-wrap items-end justify-between gap-3"
        data-ai-search-header-skeleton=""
      >
        <div className="flex min-w-0 flex-col gap-1">
          <div className={cn(BAR, "h-[1lh] w-36 text-ui-section")} />
          <div className={cn(BAR, "h-[1lh] w-96 max-w-full text-ui-caption")} />
        </div>
        <div className={cn(BAR, "h-[34px] w-64 max-w-full")} />
      </div>
      <div className={aiSearchKpiGridClassName(isWeb)} data-ai-search-kpis-skeleton="">
        {tileCount.map((tile) => (
          <div
            className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border bg-bg-elev px-4 pb-4 pt-3.5"
            key={tile}
          >
            <div className={cn(BAR, "h-[1lh] w-24 text-ui-micro")} />
            <div className={cn(BAR, "h-[1lh] w-20 text-ui-h1")} />
            {tile < 3 ? <div className={cn(BAR, "h-[1lh] w-16 text-ui-caption")} /> : null}
            {tile === 3 ? (
              <div className="flex flex-col">
                <div className={cn(BAR, "h-[1lh] w-28 text-ui-micro")} />
                <div className={cn(BAR, "mt-1 h-[1lh] w-24 text-ui-micro")} />
              </div>
            ) : (
              <div className={cn(BAR, "h-[1lh] w-24 text-ui-micro")} />
            )}
          </div>
        ))}
      </div>
      <div className={cn(BAR, "h-[1lh] w-80 max-w-full text-ui-caption")} />
      <Card className="flex min-w-0 flex-col gap-3 px-5 py-4.5" size="md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0" data-ai-search-chart-header-copy="">
            <div className={cn(BAR, "h-[1lh] w-44 text-ui-section")} />
            <div className={cn(BAR, "h-[1lh] w-36 text-ui-caption")} />
          </div>
          <div className={cn(BAR, "h-[34px] w-48 max-w-full")} />
        </div>
        <div className={cn(BAR, "h-64 w-full rounded-card")} data-ai-search-chart-skeleton="" />
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <div className={cn(BAR, "h-[1lh] w-20 text-ui-caption")} />
          <div className={cn(BAR, "h-[1lh] w-24 text-ui-caption")} />
        </div>
      </Card>
      <Card
        className="flex min-w-0 flex-col gap-3 px-5 py-4.5"
        data-ai-search-breakdown-skeleton=""
        size="md"
      >
        <div className={cn(BAR, "h-[1lh] w-40 text-ui-section")} />
        <div
          className="flex gap-0.5 border-b border-border"
          data-ai-search-breakdown-tabs-skeleton=""
        >
          {["w-14", "w-16", "w-16"].map((width, index) => (
            <div
              className={cn(
                "-mb-px border-b-2 px-3.5 py-[9px]",
                index === 0 ? "border-accent" : "border-transparent",
              )}
              key={index}
            >
              <div className={cn(BAR, "h-[1lh] text-[13.5px]", width)} />
            </div>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2" data-ai-search-signal-pills-skeleton="">
            {[0, 1, 2, 3].map((pill) => (
              <div className={cn(BAR, "h-8.5 w-20 rounded-full")} key={pill} />
            ))}
          </div>
          <div className={cn(BAR, "h-8.5 w-full sm:w-56")} />
        </div>
        <SkeletonTableFrame
          columnSpecs={aiSearchPagesColumnSpecs(isWeb)}
          density="compact"
          rows={6}
        />
      </Card>
    </DestinationShell>
  );
}

export function SearchConsoleNoDataLoading({ ariaLabel }: Readonly<{ ariaLabel: string }>) {
  return (
    <DestinationShell ariaLabel={ariaLabel} nested={false} view="no-data">
      <div className="flex w-full flex-col items-center justify-center rounded-card border border-border bg-bg-elev px-8 py-11 text-center">
        <div className={cn(BAR, "h-[54px] w-[54px] rounded-card")} />
        <div className={cn(BAR, "mt-4.5 h-6 w-64 max-w-full")} />
        <div className={cn(BAR, "mt-2 h-4 w-96 max-w-full")} />
        <div className={cn(BAR, "mt-1.5 h-4 w-72 max-w-full")} />
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <div className={cn(BAR, "h-9 w-36")} />
          <div className={cn(BAR, "h-9 w-36")} />
        </div>
      </div>
    </DestinationShell>
  );
}
