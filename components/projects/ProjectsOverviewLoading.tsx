"use client";

import { LoadingRegion, SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { useTranslations } from "next-intl";

const PLACEHOLDER_CARDS = [0, 1, 2] as const;
const PLACEHOLDER_METRICS = [0, 1, 2, 3, 4, 5] as const;

/** Route-level loading skeleton mirroring ProjectsOverviewClient and ProjectOverviewCard. */
export function ProjectsOverviewLoading() {
  const t = useTranslations("shared");
  return (
    <LoadingRegion
      statusText={t("businessLocations.loading")}
      className="mx-auto w-full max-w-[1200px]"
      contentClassName="grid gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <SkeletonBar className="h-7 w-28" />
          <SkeletonBar radius="full" className="h-5 w-7" />
        </div>
        <SkeletonBar className="h-9 w-32" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-control border border-border bg-bg-subtle p-0.5">
          <SkeletonBar className="h-7 w-20 bg-bg-elev" />
          <SkeletonBar className="h-7 w-24" />
          <SkeletonBar className="h-7 w-28" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SkeletonBar className="h-8 w-44" />
          <SkeletonBar className="h-8 w-36" />
        </div>
      </div>

      <div className="grid gap-3.5" data-projects-loading-cards="">
        {PLACEHOLDER_CARDS.map((cardIndex) => (
          <article
            key={cardIndex}
            className="overflow-hidden rounded-card border border-border bg-bg-elev"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <SkeletonBar className="size-7 shrink-0" />
                <div className="grid min-w-0 gap-1.5">
                  <div className="flex items-center gap-2">
                    <SkeletonBar className="h-4 w-32" />
                    <SkeletonBar radius="full" className="h-4 w-16" />
                  </div>
                  <SkeletonBar className="h-3 w-36" />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <SkeletonBar className="h-[30px] w-16" />
                <SkeletonBar className="h-[30px] w-[30px]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3 lg:grid-cols-6">
              {PLACEHOLDER_METRICS.map((metricIndex) => (
                <div
                  key={metricIndex}
                  className="flex min-h-[118px] min-w-0 flex-col justify-between gap-2 bg-bg-elev p-4"
                >
                  <SkeletonBar className="h-3 w-20" />
                  <SkeletonBar className="h-7 w-14" />
                  <SkeletonBar className="h-3.5 w-24" />
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </LoadingRegion>
  );
}
