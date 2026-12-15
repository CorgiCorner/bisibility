"use client";

import { Card } from "@/components/ui/Card";
import { SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import { headToHeadGridTemplate } from "@/lib/competitors/head-to-head-view";
import { cn } from "@/lib/ui/cn";
import * as sov from "./competitors-sov-layout";
import { COMPETITOR_SET_WORKSPACE_COLUMN_SPECS } from "./set/competitor-set-columns";

const rowKeys = ["r1", "r2", "r3", "r4", "r5"] as const;

export const HEAD_TO_HEAD_LOADING_GRID_TEMPLATE = headToHeadGridTemplate(4, { showActions: true });

function CompetitorsComparisonToolbarSkeleton({ showExport }: Readonly<{ showExport: boolean }>) {
  return (
    <div className="flex flex-col gap-3" data-competitors-comparison-toolbar="">
      <div
        className="flex flex-wrap items-center gap-2 rounded-control border border-border bg-bg-sunken px-3 py-2.5"
        data-competitors-scope-controls=""
      >
        {sov.SCOPE_CONTROL_BAR_CLASSES.map((cls, i) => (
          <SkeletonBar tone="header" className={cls} key={i} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {sov.COMPARISON_FILTER_BAR_CLASSES.map((cls, i) => (
            <SkeletonBar className={cls} key={i} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SkeletonBar className="h-8.5 w-32" />
          <SkeletonBar className="h-8.5 w-36" />
          {showExport ? <SkeletonBar className="h-8.5 w-24" /> : null}
        </div>
      </div>
    </div>
  );
}

export function CompetitorsOverviewBody() {
  return (
    <>
      <CompetitorsComparisonToolbarSkeleton showExport />
      <div className="flex min-w-0 flex-col gap-5">
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          data-competitors-kpi-strip=""
        >
          {["k1", "k2", "k3", "k4"].map((key) => (
            <div
              className="flex min-w-0 flex-col gap-1 rounded-card border border-border bg-bg-elev p-3"
              key={key}
            >
              <SkeletonBar className="h-[1lh] w-20 text-ui-micro" />
              <SkeletonBar className="h-[1lh] w-16 text-ui-body" />
              <SkeletonBar className="h-[1lh] w-28 max-w-full text-ui-micro" />
            </div>
          ))}
        </div>
        <div className="rounded-card border border-border bg-bg-elev px-5 py-4.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <SkeletonBar className="h-4 w-[150px]" />
              <SkeletonBar className="h-3 w-[260px]" />
            </div>
          </div>
          <SkeletonBar className="mt-3 h-4 w-full max-w-[420px]" />
          <div className={sov.SOV_LIST_CLASS} data-competitors-sov-list="">
            {sov.SOV_WIDTHS.map((width, index) => (
              <div className={sov.SOV_ROW_CLASS} data-competitors-sov-row="" key={width}>
                <SkeletonBar className="h-[30px] w-[30px] shrink-0" />
                <span className={sov.SOV_NAME_COL_CLASS}>
                  <span className="min-w-0 flex-1">
                    <SkeletonBar className="h-[1lh] w-28 max-w-full text-[13px]" />
                    {index > 0 ? (
                      <SkeletonBar className="h-[1lh] w-24 max-w-full text-[10.5px]" />
                    ) : null}
                  </span>
                  {index === 0 ? <SkeletonBar radius="full" className="h-4 w-8 shrink-0" /> : null}
                </span>
                <span className="h-2.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-bg-sunken">
                  <span
                    className="block h-full motion-safe:animate-pulse rounded-full bg-border"
                    style={{ width }}
                  />
                </span>
                <div className={sov.SOV_VALUE_COL_CLASS}>
                  <SkeletonBar className="h-3.5 w-full" />
                </div>
                <div className="hidden items-center gap-3 xl:flex">
                  {sov.SOV_METRIC_WIDTHS.map((metricWidth, metricIdx) => (
                    <SkeletonBar className={cn("h-3", metricWidth)} key={metricIdx} />
                  ))}
                </div>
                {index > 0 ? (
                  <div className="flex items-center gap-1.5" data-competitors-sov-actions="">
                    {sov.SOV_ACTION_BAR_CLASSES.map((cls, actionIdx) => (
                      <SkeletonBar className={cls} key={actionIdx} />
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-border pt-3.5">
            <SkeletonBar className="h-3 w-full max-w-[420px]" />
          </div>
        </div>
        <div
          className="overflow-hidden rounded-card border border-border bg-bg-elev"
          data-competitors-opportunities=""
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5"
            data-competitors-opportunities-header=""
          >
            <div className="min-w-0">
              <SkeletonBar className="h-[1lh] w-44 text-ui-section" />
              <SkeletonBar className="mt-0.5 h-[1lh] w-72 max-w-full text-[12px]" />
            </div>
            <SkeletonBar className="h-8 w-44 shrink-0" />
          </div>
          <div className="overflow-x-auto" inert>
            <div className="min-w-[620px]">
              <div
                className={cn(
                  sov.OVERVIEW_TABLE_GRID,
                  "border-y border-border bg-bg-sunken px-4.5 py-2.5",
                )}
                data-competitors-opportunities-head=""
              >
                {sov.OVERVIEW_HEAD_END_ALIGNED.map((endAligned, index) => (
                  <SkeletonBar
                    tone="header"
                    className={cn("h-2.5 w-12", endAligned && "justify-self-end")}
                    key={index}
                  />
                ))}
              </div>
              {rowKeys.map((key, rowIndex) => (
                <div
                  className={cn(
                    sov.OVERVIEW_TABLE_GRID,
                    rowIndex > 0 && "border-t border-border",
                    "px-4.5 py-2.5",
                  )}
                  key={key}
                >
                  <SkeletonBar className="h-3.5 w-[70%]" />
                  <SkeletonBar className="h-3.5 w-10 justify-self-end" />
                  <SkeletonBar radius="full" className="h-5.5 w-10" />
                  <div className="flex min-w-0 items-center gap-2">
                    <SkeletonBar radius="full" className="h-5.5 w-10 shrink-0" />
                    <SkeletonBar className="h-3 w-20" />
                  </div>
                  <SkeletonBar className="h-3.5 w-8 justify-self-end" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function CompetitorsGapLoadingBody() {
  return (
    <>
      <CompetitorsComparisonToolbarSkeleton showExport={false} />
      <Card className="overflow-hidden p-0" data-competitors-gap-card="" size="md">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4.5 py-[15px]">
          <div className="flex min-w-0 flex-col gap-1">
            <SkeletonBar className="h-[1lh] w-48 text-ui-section" />
            <SkeletonBar className="h-[1lh] w-72 max-w-full text-[11px]" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBar className="h-8 w-20" />
          </div>
        </div>
        <div
          className="flex flex-col gap-2.5 border-t border-border bg-bg-elev px-4.5 py-2.5"
          data-competitors-gap-toolbar=""
        >
          <div className="flex flex-wrap items-center gap-2">
            <SkeletonBar className="h-8.5 min-w-[200px] flex-1 sm:max-w-[260px]" />
            <SkeletonBar className="h-8.5 w-44" />
            <div className="flex flex-wrap gap-1.5">
              {rowKeys.map((chip) => (
                <SkeletonBar radius="full" className="h-6 w-20" key={chip} />
              ))}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto" inert>
          <div className="min-w-[780px]">
            <div
              className="grid items-center gap-x-2.5 border-y border-border bg-bg-sunken px-4.5 py-2.5"
              style={{ gridTemplateColumns: HEAD_TO_HEAD_LOADING_GRID_TEMPLATE }}
            >
              {sov.GAP_HEADER_BAR_CLASSES.map((cls, i) => (
                <SkeletonBar tone="header" className={cls} key={i} />
              ))}
            </div>
            {rowKeys.map((rowKey, rowIndex) => (
              <div
                className={cn(
                  "grid items-center gap-x-2.5 border-border px-4.5 py-2.5",
                  rowIndex < rowKeys.length - 1 && "border-b",
                )}
                key={rowKey}
                style={{ gridTemplateColumns: HEAD_TO_HEAD_LOADING_GRID_TEMPLATE }}
              >
                {sov.GAP_ROW_BAR_CLASSES.map((cls, barIdx) => (
                  <SkeletonBar className={cls} key={barIdx} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </>
  );
}

export function CompetitorsDiscoverLoadingBody() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-bg-elev px-4 py-3"
        data-competitors-discover-intro=""
      >
        <div className="min-w-0">
          <SkeletonBar className="h-[1lh] w-48 text-[14px]" />
          <SkeletonBar className="mt-0.5 h-[1lh] w-80 max-w-full text-[12px]" />
        </div>
        <SkeletonBar className="h-[34px] w-60 max-w-full" />
      </div>
      <div className="grid min-w-0 gap-3 rounded-card border border-border bg-bg-elev p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <SkeletonBar className="h-[1lh] w-40 text-[13.5px]" />
              <SkeletonBar radius="full" className="h-5 w-14" />
            </div>
            <SkeletonBar className="h-[1lh] w-72 max-w-full text-[12px]" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SkeletonBar className="h-8.5 w-44" />
            <SkeletonBar radius="full" className="h-7 w-28" />
          </div>
        </div>
        <div className="overflow-x-auto rounded-control border border-border" inert>
          <div className="min-w-[680px]">
            <div className="grid grid-cols-[2fr_1.4fr_1fr_1fr_1fr] items-center gap-3 border-b border-border bg-bg-sunken px-3 py-2">
              {rowKeys.map((col) => (
                <SkeletonBar tone="header" className="h-3 w-16" key={col} />
              ))}
            </div>
            {rowKeys.map((rowKey, rowIndex) => (
              <div
                className={cn(
                  "grid grid-cols-[2fr_1.4fr_1fr_1fr_1fr] items-center gap-3 px-3 py-2.5",
                  rowIndex < 4 && "border-b border-border-soft",
                )}
                key={rowKey}
              >
                {sov.DISCOVER_ROW_BAR_CLASSES.map((cls, barIdx) => (
                  <SkeletonBar className={cls} key={barIdx} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CompetitorsTrackedLoadingBody() {
  return (
    <Card className="min-w-0 overflow-hidden p-0" data-competitors-tracked-card="">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0">
          <SkeletonBar className="h-[1lh] w-28 text-[15px]" />
          <SkeletonBar className="mt-1 h-[1lh] w-96 max-w-full text-[12.5px] leading-5" />
        </div>
        <SkeletonBar className="h-8.5 w-36 shrink-0" />
      </div>
      <SkeletonTableFrame
        bordered={false}
        columnSpecs={COMPETITOR_SET_WORKSPACE_COLUMN_SPECS}
        density="standard"
        headerTopBorder
        rows={5}
      />
    </Card>
  );
}
