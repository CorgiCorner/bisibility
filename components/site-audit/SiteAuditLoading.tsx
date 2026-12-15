"use client";

import { PageContent } from "@/components/shell/PageContent";
import { Card } from "@/components/ui/Card";
import { useDataTableLayout } from "@/components/ui/data-table/data-table-layout-store";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  LoadingRegion,
  observeSkeletonWidth,
  SkeletonBar,
  type SkeletonTableColumnSpec,
  SkeletonTableFrame,
} from "@/components/ui/LoadingSkeleton";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import { cn } from "@/lib/ui/cn";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { siteAuditTableLayout } from "./site-audit-table-layout";

const SITE_AUDIT_PAGES_COLUMN_SPECS: readonly SkeletonTableColumnSpec[] = [
  {
    id: "url",
    size: siteAuditTableLayout.url.size,
    minSize: siteAuditTableLayout.url.minSize,
    flex: siteAuditTableLayout.url.meta.flex,
  },
  { id: "status", ...siteAuditTableLayout.status },
  { id: "indexable", ...siteAuditTableLayout.indexable },
  { id: "links", ...siteAuditTableLayout.links },
  {
    id: "issues",
    size: siteAuditTableLayout.issues.size,
    minSize: siteAuditTableLayout.issues.minSize,
    flex: siteAuditTableLayout.issues.meta.flex,
  },
];

const SITE_AUDIT_REPORT_TAB_WIDTHS = ["w-14", "w-14", "w-16"] as const;

export function SiteAuditPageLoading() {
  const t = useTranslations("projectSiteAudit");
  return (
    <PageContent>
      <LoadingRegion
        label={t("loadingPage")}
        statusText={t("loadingPage")}
        contentClassName="grid min-w-0 gap-4"
      >
        <Card className="grid gap-4">
          <div className="grid max-w-xl gap-1">
            <SkeletonBar className="h-[1lh] w-36 text-base" />
            <p className="m-0 text-ui-body text-fg-muted">{t("description", { domain: "..." })}</p>
          </div>
          <div className="max-w-xl">
            <div className="mt-4 grid gap-3">
              <div className="grid gap-1.5">
                <SkeletonBar className="h-[1lh] w-24 text-ui-body" />
                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    className="flex h-11 w-full items-center justify-between gap-2 rounded-control border border-border-control px-3 sm:h-10 sm:w-44"
                    data-site-audit-loading-compound=""
                  >
                    <SkeletonBar className="h-4 w-14" />
                    <SkeletonBar className="h-5 w-10" />
                  </div>
                  <SkeletonBar className="h-11 w-32 sm:h-10" />
                </div>
              </div>
              <div
                className="grid gap-2 rounded-control border border-border bg-bg-subtle/60 px-3.5 py-2.5"
                data-site-audit-loading-help=""
              >
                <p className="m-0 text-ui-caption text-fg-muted">{t("cost")}</p>
              </div>
            </div>
          </div>
        </Card>
        <EmptyState
          icon={<MagnifyingGlassIcon size={24} weight="regular" />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          bullets={[t("bullets.0"), t("bullets.1"), t("bullets.2")]}
        />
      </LoadingRegion>
    </PageContent>
  );
}

export function SiteAuditResultsLoading({
  label,
  rows = 3,
  variant = "report",
}: Readonly<{ label: string; rows?: number; variant?: "report" | "pages" }>) {
  const rowCount = Math.max(1, rows);
  const { columnSizing } = useDataTableLayout("site-audit-results");
  const [containerWidth, setContainerWidth] = useState(0);
  const disconnectRef = useRef<(() => void) | undefined>(undefined);
  const scrollRef = useCallback((node: HTMLDivElement | null) => {
    disconnectRef.current?.();
    disconnectRef.current = observeSkeletonWidth(node, setContainerWidth);
  }, []);
  if (variant === "pages") {
    return (
      <div className="min-w-0">
        <LoadingStatus text={label} />
        <section aria-busy="true" aria-label={label} className="grid min-w-0 gap-4">
          <div aria-hidden="true" className="grid min-w-0 gap-4">
            <Card className="overflow-hidden p-0">
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                data-site-audit-pages-toolbar=""
              >
                <SkeletonBar className="h-[1lh] w-28 text-[14px]" />
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <SkeletonBar radius="full" className="h-7 w-24" />
                    <SkeletonBar radius="full" className="h-7 w-28" />
                  </div>
                  <SkeletonBar className="h-8.5 w-full sm:w-56" />
                </div>
              </div>
              <SkeletonTableFrame
                columnSizing={columnSizing}
                columnSpecs={SITE_AUDIT_PAGES_COLUMN_SPECS}
                containerWidth={containerWidth}
                edgePadding
                scrollRef={scrollRef}
                rows={rowCount}
                density="comfortable"
                bordered={false}
                headerTopBorder
              />
            </Card>
            <SkeletonBar className="h-[1lh] w-80 max-w-full text-[11px]" />
          </div>
        </section>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <LoadingStatus text={label} />
      <section aria-busy="true" aria-label={label} className="grid min-w-0 gap-4">
        <div aria-hidden="true" className="grid min-w-0 gap-4">
          <div
            className="flex min-w-0 flex-wrap items-center justify-between gap-2"
            data-site-audit-loading-meta=""
          >
            <SkeletonBar className="h-[1lh] w-60 max-w-full text-ui-caption" />
            <div className="flex flex-wrap items-center gap-1.5">
              <SkeletonBar radius="full" className="h-[22px] w-24" />
              <SkeletonBar radius="full" className="h-[22px] w-28" />
            </div>
          </div>
          <div
            className="overflow-hidden rounded-card border border-border bg-bg-elev"
            data-site-audit-loading-health=""
          >
            <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
              {["health", "pages", "errors", "warnings"].map((cell, index) => (
                <div
                  key={cell}
                  className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5"
                >
                  <SkeletonBar className="h-[1lh] w-20 text-[11px]" />
                  <div className="flex flex-wrap items-center gap-2.5">
                    {index === 0 ? (
                      <SkeletonBar radius="full" className="h-7 w-7 shrink-0" />
                    ) : null}
                    <SkeletonBar className="h-[21px] w-12" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="grid min-w-0 gap-3">
            <div className="flex gap-0.5 border-b border-border" data-site-audit-loading-tabs="">
              {SITE_AUDIT_REPORT_TAB_WIDTHS.map((width, index) => (
                <div
                  key={`${width}-${index}`}
                  className={cn(
                    "-mb-px border-b-2 px-3.5 py-[9px]",
                    index === 0 ? "border-accent" : "border-transparent",
                  )}
                >
                  <SkeletonBar className={cn("h-[1lh] text-[13.5px]", width)} />
                </div>
              ))}
            </div>
            <Card className="grid gap-3" data-site-audit-loading-issues="">
              <SkeletonBar className="h-[1lh] w-64 max-w-full text-ui-caption" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {["all", "error", "warning", "info"].map((filter) => (
                    <SkeletonBar key={filter} radius="full" className="h-7 w-16" />
                  ))}
                </div>
                <SkeletonBar className="h-8.5 w-full sm:w-64" />
              </div>
              <ul className="m-0 grid list-none divide-y divide-border p-0">
                {Array.from({ length: rowCount }, (_, index) => (
                  <li
                    key={index}
                    className="grid justify-items-start gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <SkeletonBar className="h-[1lh] w-56 max-w-full text-ui-body" />
                    <SkeletonBar className="h-[30px] w-20" />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
