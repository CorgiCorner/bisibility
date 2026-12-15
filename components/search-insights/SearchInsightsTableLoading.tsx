"use client";

import { useDataTableLayout } from "@/components/ui/data-table/data-table-layout-store";
import { observeSkeletonWidth, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import { FIRST_VIEW_ROWS } from "@/lib/search-insights/constants";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { SkeletonTextReserve } from "./SearchInsightsGa4Skeleton";
import { SEARCH_INSIGHTS_TABLE_DENSITY } from "./SearchInsightsTableFrame";
import {
  type SearchInsightsPagesSkeletonVariant,
  searchInsightsPagesSkeletonSpecs,
} from "./search-insights-skeleton-layout";

const BAR = "motion-safe:animate-pulse rounded-control bg-bg-sunken";

export function SearchInsightsTableLoading({
  emptyReason = "noTraffic",
  pages = false,
  rows = FIRST_VIEW_ROWS,
  showPagesLens = false,
  variant = "search",
}: Readonly<{
  emptyReason?: "noTraffic" | "waitingForDays";
  pages?: boolean;
  rows?: number;
  showPagesLens?: boolean;
  variant?: SearchInsightsPagesSkeletonVariant;
}>) {
  const t = useTranslations("projectSearchInsights");
  const title = pages ? t("copy.topPages") : t("copy.topQueries");
  const columnSpecs = searchInsightsPagesSkeletonSpecs(pages ? variant : "search");
  const { columnSizing } = useDataTableLayout(
    pages ? "search-insights-pages" : "search-insights-queries",
  );
  const [containerWidth, setContainerWidth] = useState(0);
  const disconnectRef = useRef<(() => void) | undefined>(undefined);
  const scrollRef = useCallback((node: HTMLDivElement | null) => {
    disconnectRef.current?.();
    disconnectRef.current = observeSkeletonWidth(node, setContainerWidth);
  }, []);

  return (
    <section
      aria-hidden
      className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev"
    >
      <div className="flex min-w-0 items-start gap-2 px-4 pb-3 pt-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="m-0 min-w-0 text-ui-body-relaxed font-semibold">{title}</h2>
          <div className={`${BAR} h-[1lh] w-64 max-w-full text-ui-caption`} />
        </div>
      </div>
      {rows === 0 ? (
        <div className="flex border-t border-border px-4 py-5" data-skeleton-empty="">
          <SkeletonTextReserve className="text-ui-body" text={t(`body.${emptyReason}`)} />
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2.5 px-4 pb-3">
            <div className={`${BAR} h-[34px] min-w-0 flex-1 sm:max-w-[320px]`} />
            {pages && showPagesLens ? (
              <div
                className="ms-auto flex min-h-[34px] shrink-0 items-center gap-0.5 rounded-control border border-border bg-bg-sunken p-0.5"
                data-search-insights-pages-lens-skeleton=""
              >
                <span className="h-7 w-16 motion-safe:animate-pulse rounded-control bg-bg-elev" />
                <span className="h-7 w-16 motion-safe:animate-pulse rounded-control bg-border" />
              </div>
            ) : null}
          </div>
          <SkeletonTableFrame
            columnSizing={columnSizing}
            columnSpecs={columnSpecs}
            containerWidth={containerWidth}
            scrollRef={scrollRef}
            rows={rows}
            density={SEARCH_INSIGHTS_TABLE_DENSITY}
            bordered={false}
            headerTopBorder
            pagination
          />
        </>
      )}
    </section>
  );
}
