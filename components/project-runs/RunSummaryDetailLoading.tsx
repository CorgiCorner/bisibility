"use client";

import { PageContent } from "@/components/shell/PageContent";
import { LoadingRegion, SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { useTranslations } from "next-intl";

const PLACEHOLDER_SECTIONS = [0, 1] as const;
const PLACEHOLDER_ROWS = [0, 1, 2, 3] as const;

/** Route loading skeleton mirroring CheckSummaryDetails inside PageContent. */
export function RunSummaryDetailLoading() {
  const t = useTranslations("shared");
  return (
    <PageContent>
      <LoadingRegion
        statusText={t("businessLocations.loading")}
        contentClassName="grid min-w-0 gap-3"
      >
        <header className="flex flex-col items-start gap-3">
          <div className="grid min-w-0 gap-2">
            <SkeletonBar className="h-7 w-56" />
            <SkeletonBar className="h-4 w-72" />
            <SkeletonBar className="h-3.5 w-48" />
          </div>
          <SkeletonBar className="h-4 w-36" />
        </header>

        {PLACEHOLDER_SECTIONS.map((sectionIndex) => (
          <section
            key={sectionIndex}
            className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev"
          >
            <div className="border-b border-border px-4 py-2.5">
              <SkeletonBar className="h-4 w-40" />
            </div>
            <div className="divide-y divide-border-soft">
              {PLACEHOLDER_ROWS.map((rowIndex) => (
                <div
                  key={rowIndex}
                  className="flex min-w-0 flex-wrap items-start justify-between gap-2 px-4 py-3"
                >
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <SkeletonBar className={rowIndex % 2 === 0 ? "h-4 w-56" : "h-4 w-44"} />
                    <SkeletonBar className="h-3 w-32" />
                  </div>
                  <SkeletonBar className="h-5 w-16 shrink-0" />
                </div>
              ))}
            </div>
          </section>
        ))}
      </LoadingRegion>
    </PageContent>
  );
}
