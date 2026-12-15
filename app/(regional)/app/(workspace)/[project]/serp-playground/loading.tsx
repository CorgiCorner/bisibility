"use client";

import { PageContent } from "@/components/shell/PageContent";
import { Card } from "@/components/ui/Card";
import { LoadingRegion, SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { useTranslations } from "next-intl";

const PLACEHOLDER_PANELS = [0, 1] as const;
const PLACEHOLDER_ROWS = [0, 1, 2, 3, 4] as const;

export default function SerpPlaygroundLoading() {
  const t = useTranslations("shared");
  return (
    <PageContent variant="section">
      <LoadingRegion
        statusText={t("businessLocations.loading")}
        contentClassName="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5"
      >
        <SkeletonBar className="h-4 w-72" />

        <Card className="grid min-w-0 gap-5 p-5">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="flex min-w-0 flex-col gap-1.5">
              <SkeletonBar className="h-3 w-16" />
              <SkeletonBar className="h-11 w-full sm:h-10" />
            </div>
            <SkeletonBar className="h-11 w-full sm:h-10 sm:w-28" />
          </div>

          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid gap-1.5">
              <SkeletonBar className="h-3 w-20" />
              <SkeletonBar className="h-11 w-full sm:h-10" />
            </div>
            <div className="grid gap-1.5">
              <SkeletonBar className="h-3 w-20" />
              <SkeletonBar className="h-11 w-full sm:h-10" />
            </div>
            <div className="grid gap-1.5">
              <SkeletonBar className="h-3 w-16" />
              <SkeletonBar className="h-11 w-full sm:h-10" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <SkeletonBar className="h-6 w-24" />
              <SkeletonBar className="h-6 w-24" />
            </div>
            <SkeletonBar className="h-11 w-28 sm:h-10" />
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SkeletonBar className="h-8 w-28" />
          <SkeletonBar className="h-8 w-52" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {PLACEHOLDER_PANELS.map((panelIndex) => (
            <div
              key={panelIndex}
              className="min-h-[280px] rounded-card border border-border bg-bg-elev p-5 lg:min-h-[360px]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                <SkeletonBar className="h-4 w-36" />
                <SkeletonBar radius="full" className="h-5 w-16" />
              </div>
              <div className="mt-3 divide-y divide-border-soft">
                {PLACEHOLDER_ROWS.map((rowIndex) => (
                  <div key={rowIndex} className="grid gap-1.5 py-3">
                    <SkeletonBar className={rowIndex % 2 === 0 ? "h-4 w-3/4" : "h-4 w-2/3"} />
                    <SkeletonBar className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </LoadingRegion>
    </PageContent>
  );
}
