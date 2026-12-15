"use client";

import { PageContent } from "@/components/shell/PageContent";
import { LoadingRegion, SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { useTranslations } from "next-intl";

const PLACEHOLDER_ITEMS = [0, 1, 2] as const;

/** Route loading skeleton mirroring AiRunResults inside PageContent. */
export function AiRunDetailLoading() {
  const t = useTranslations("shared");
  return (
    <PageContent>
      <LoadingRegion statusText={t("businessLocations.loading")} contentClassName="grid gap-5">
        <SkeletonBar className="h-8.5 w-28" />
        <header className="grid gap-2">
          <SkeletonBar className="h-7 w-64" />
          <SkeletonBar className="h-3.5 w-44" />
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <SkeletonBar className="h-6 w-24" />
            <SkeletonBar className="h-6 w-20" />
            <SkeletonBar className="h-6 w-28" />
            <SkeletonBar className="h-6 w-20" />
          </div>
        </header>
        {PLACEHOLDER_ITEMS.map((itemIndex) => (
          <article
            key={itemIndex}
            className="grid gap-3 rounded-card border border-border bg-bg-elev p-4"
          >
            <SkeletonBar className="h-4 w-72" />
            <SkeletonBar className="h-3.5 w-48" />
            <SkeletonBar className="h-3.5 w-40" />
            <div className="grid gap-2 pt-1">
              <SkeletonBar className="h-3.5 w-full" />
              <SkeletonBar className="h-3.5 w-11/12" />
              <SkeletonBar className="h-3.5 w-2/3" />
            </div>
          </article>
        ))}
      </LoadingRegion>
    </PageContent>
  );
}
