import { Card } from "@/components/ui/Card";
import { SkeletonBar } from "@/components/ui/LoadingSkeleton";
import { tableHeaderClassName } from "@/components/ui/table-header-styles";
import { cn } from "@/lib/ui/cn";
import type { ReactNode } from "react";

export function LoadingBar({ className }: Readonly<{ className?: string }>) {
  return (
    <div className={cn("motion-safe:animate-pulse rounded-control bg-bg-sunken", className)} />
  );
}

export function LoadingPanel({
  children,
  className,
}: Readonly<{ children: ReactNode; className?: string }>) {
  return <Card className={cn("min-w-0", className)}>{children}</Card>;
}

/** A loading table has no data, selection, sorting or provider side effects. */
export function LoadingTable({
  columns,
  rowHeight = 54,
}: Readonly<{ columns: readonly number[]; rowHeight?: number }>) {
  const width = columns.reduce((sum, column) => sum + column, 0);
  return (
    <div className="min-w-0 overflow-x-auto" data-loading-table inert>
      <div style={{ minWidth: width }}>
        <div className={cn(tableHeaderClassName, "flex h-10.5")}>
          {columns.map((column, index) => (
            <div
              className="flex shrink-0 items-center px-3"
              key={`heading-${index}`}
              style={{ width: `${(100 * column) / width}%` }}
            >
              <LoadingBar className="h-2.5 w-12 max-w-full bg-border" />
            </div>
          ))}
        </div>
        {Array.from({ length: 6 }, (_, row) => (
          <div
            className="flex border-b border-border"
            key={`row-${row}`}
            style={{ minHeight: rowHeight }}
          >
            {columns.map((column, index) => (
              <div
                className="flex shrink-0 items-center px-3"
                key={`cell-${index}`}
                style={{ width: `${(100 * column) / width}%` }}
              >
                <LoadingBar className={index === 0 ? "h-3.5 w-3.5" : "h-3 w-3/4"} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Compact AI Visibility Engines table skeleton with two 36px section-group headers. */
export function AiVisibilityEnginesTable() {
  return (
    <div
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-density="compact"
    >
      <div
        className="flex items-center gap-4 border-b border-border bg-table-header-bg px-4"
        style={{ height: 42 }}
      >
        {[0, 1, 2, 3].map((col) => (
          <div key={col} className={col === 0 ? "min-w-0 flex-[2]" : "min-w-0 flex-1"}>
            <SkeletonBar tone="header" className="h-3 w-24" />
          </div>
        ))}
      </div>
      {[6, 1].map((rowCount, group) => (
        <div key={group}>
          <div
            className="flex items-center border-b border-border-soft bg-bg-sunken/50 px-4"
            data-engines-section-row=""
            style={{ height: 36 }}
          >
            <SkeletonBar tone="header" className="h-3 w-28" />
          </div>
          {Array.from({ length: rowCount }, (_, row) => (
            <div
              key={row}
              className="flex items-center gap-4 border-b border-border-soft px-4 py-2 last:border-b-0"
              data-engines-item-row=""
              style={{ height: 56 }}
            >
              {[0, 1, 2, 3].map((col) => (
                <div
                  key={col}
                  className={col === 0 ? "grid min-w-0 flex-[2] gap-1" : "min-w-0 flex-1"}
                >
                  <SkeletonBar className={col === 0 ? "h-3.5 w-[72%]" : "h-3.5 w-[58%]"} />
                  {col === 0 ? <SkeletonBar className="h-3 w-36" /> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Run history filter + rows skeleton shared with AI Visibility prompts runs tab. */
export function AiVisibilityHistorySkeleton() {
  return (
    <div className="space-y-4" data-visibility-section="history">
      <div className="rounded-card border border-border bg-bg-elev p-4">
        <SkeletonBar className="h-4 w-36" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <SkeletonBar className="h-8.5 w-48" />
          <SkeletonBar className="h-8.5 w-48" />
          <SkeletonBar className="h-8.5 w-24" />
          <SkeletonBar className="h-8.5 w-24" />
          <SkeletonBar className="h-8.5 w-24" />
        </div>
        <SkeletonBar className="mt-3 h-3 w-72" />
      </div>
      <div className="divide-y divide-border-soft rounded-card border border-border bg-bg-elev">
        {[0, 1, 2, 3, 4].map((runRow) => (
          <div key={runRow} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="grid gap-1.5">
              <SkeletonBar className="h-4 w-48" />
              <SkeletonBar className="h-3 w-32" />
            </div>
            <SkeletonBar className="h-6 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatTileSkeletonCard({
  captionClassName = "h-[2lh] w-full max-w-52 text-ui-micro",
}: Readonly<{ captionClassName?: string }>) {
  return (
    <div
      className="flex min-w-0 flex-col gap-1.5 rounded-card border border-border bg-bg-elev px-4 pb-4 pt-3.5"
      data-stat-tile-skeleton=""
    >
      <SkeletonBar className="h-[1lh] w-24 text-ui-micro" />
      <SkeletonBar className="h-[1lh] w-16 text-ui-h1" />
      <SkeletonBar className={captionClassName} />
    </div>
  );
}

export function AiVisibilitySearchConsoleSkeleton() {
  return (
    <div
      className="space-y-3 rounded-card border border-border bg-bg-elev p-3"
      data-visibility-section="searchConsole"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <SkeletonBar className="h-[1lh] w-36 text-ui-body" />
            <SkeletonBar radius="full" className="h-4.5 w-28" />
          </div>
          <SkeletonBar className="h-[1lh] w-64 max-w-full text-ui-caption" />
          <SkeletonBar className="h-[1lh] w-36 max-w-full text-ui-caption" />
        </div>
        <SkeletonBar className="h-8.5 w-24 shrink-0" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((metric) => (
          <div className="min-w-0" key={metric}>
            <SkeletonBar className="h-[1lh] w-16 text-ui-caption" />
            <SkeletonBar className="h-[1lh] w-14 text-ui-body" />
          </div>
        ))}
      </div>
    </div>
  );
}
