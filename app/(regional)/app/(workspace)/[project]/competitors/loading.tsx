"use client";

import {
  CompetitorsDiscoverLoadingBody,
  CompetitorsGapLoadingBody,
  CompetitorsOverviewBody,
  CompetitorsTrackedLoadingBody,
} from "@/components/competitors/CompetitorsLoadingSections";
import { PageContent } from "@/components/shell/PageContent";
import { uniformSkeletonColumns } from "@/components/ui/data-table/data-table-sizing";
import { LoadingRegion, SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import { parseCompetitorTab } from "@/lib/competitors/workspace-navigation";
import { cn } from "@/lib/ui/cn";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

const workspaceTabs = [
  { key: "overview", width: "w-16", badge: false },
  { key: "gap", width: "w-24", badge: true },
  { key: "discover", width: "w-16", badge: true },
  { key: "tracked", width: "w-14", badge: true },
] as const;

export default function CompetitorsLoading() {
  const t = useTranslations("shared");
  const activeTab = parseCompetitorTab(useSearchParams()?.get("tab"));

  return (
    <PageContent>
      <LoadingRegion
        statusText={t("businessLocations.loading")}
        contentClassName="flex flex-col gap-5"
      >
        <div
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-bg-elev px-3 py-1.5"
          data-competitors-domain-switcher=""
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <SkeletonBar className="h-3.5 w-3.5 shrink-0" />
            <SkeletonBar className="h-[1lh] w-28 text-[12px]" />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <SkeletonBar className="h-[26px] w-28" />
            <SkeletonBar className="h-[26px] w-20" />
            <SkeletonBar className="h-[26px] w-24" />
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-stretch justify-between gap-x-3 border-b border-border">
          <div className="flex min-h-12 max-w-full flex-none gap-1 overflow-x-auto">
            {workspaceTabs.map((tab) => (
              <div
                key={tab.key}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-2 px-3.5 py-3",
                  activeTab === tab.key ? "border-accent" : "border-transparent",
                )}
                data-active={activeTab === tab.key ? "true" : undefined}
              >
                <SkeletonBar className={cn("h-3.5", tab.width)} />
                {tab.badge ? <SkeletonBar radius="full" className="h-5 w-6" /> : null}
              </div>
            ))}
          </div>
          <div className="my-2 ml-auto flex max-w-full flex-wrap items-center gap-2 self-center">
            <SkeletonBar className="h-8 w-28" />
            <SkeletonBar className="h-8 w-32" />
          </div>
        </div>

        <div
          className="flex min-w-0 flex-col gap-5"
          data-competitors-loading-tab={activeTab ?? "neutral"}
        >
          {activeTab === "overview" ? (
            <CompetitorsOverviewBody />
          ) : activeTab === "gap" ? (
            <CompetitorsGapLoadingBody />
          ) : activeTab === "discover" ? (
            <CompetitorsDiscoverLoadingBody />
          ) : activeTab === "tracked" ? (
            <CompetitorsTrackedLoadingBody />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <SkeletonBar className="h-8.5 w-40" />
                <SkeletonBar className="h-8.5 w-28" />
              </div>
              <SkeletonTableFrame
                columnSpecs={uniformSkeletonColumns(6, 130)}
                density="compact"
                rows={6}
              />
            </>
          )}
        </div>
      </LoadingRegion>
    </PageContent>
  );
}
