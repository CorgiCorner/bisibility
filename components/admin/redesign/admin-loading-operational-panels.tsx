import { Card } from "@/components/ui/Card";
import { uniformSkeletonColumns } from "@/components/ui/data-table/data-table-sizing";
import { SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import type { ReactNode } from "react";

export function StatusLoadingLayout() {
  return (
    <div
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-oss-status-skeleton=""
    >
      <div className="border-b border-border px-4 py-3">
        <SkeletonBar className="h-4 w-20" />
      </div>
      <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
        {[0, 1, 2, 3].map((cell) => (
          <div
            key={cell}
            className="flex min-h-[104px] flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5"
          >
            <SkeletonBar className="h-3 w-24" />
            <div className="flex flex-wrap items-baseline gap-2">
              <SkeletonBar className="h-5 w-14" />
              <SkeletonBar radius="full" className="h-5 w-16" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WorkerLoadingLayout() {
  return (
    <>
      <Card size="lg" className="min-w-0 space-y-4">
        <SkeletonBar className="h-4 w-36" />
        <SkeletonBar className="h-3 w-72" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 9 }, (_, item) => (
            <div key={item} className="grid gap-2 py-1">
              <SkeletonBar className="h-3 w-24" />
              <SkeletonBar className="h-6 w-20" />
            </div>
          ))}
        </div>
      </Card>
      <Card size="lg" className="min-w-0 space-y-4">
        <SkeletonBar className="h-4 w-40" />
        <SkeletonBar className="h-3 w-64" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, item) => (
            <div key={item} className="grid gap-2 py-1">
              <SkeletonBar className="h-3 w-24" />
              <SkeletonBar className="h-6 w-16" />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

export function ChecksLoadingLayout() {
  return (
    <>
      <Card size="lg" className="min-w-0 space-y-5">
        <SkeletonBar className="h-4 w-40" />
        <SkeletonBar className="h-3 w-72" />
        {[0, 1].map((windowIdx) => (
          <div key={windowIdx} className="space-y-2.5">
            <SkeletonBar className="h-3 w-28" />
            <div className="overflow-hidden rounded-control border border-border bg-bg-elev">
              <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 xl:grid-cols-7">
                {Array.from({ length: 7 }, (_, item) => (
                  <div key={item} className="grid gap-1.5 bg-bg-elev p-3">
                    <SkeletonBar className="h-3 w-16" />
                    <SkeletonBar className="h-5 w-12" />
                  </div>
                ))}
                <div aria-hidden="true" data-grid-filler="" className="bg-bg-elev xl:hidden" />
              </div>
            </div>
          </div>
        ))}
        {[0, 1].map((block) => (
          <div key={block} className="space-y-2">
            <SkeletonBar className="h-4 w-36" />
            <SkeletonBar className="h-3 w-64" />
            <SkeletonBar className="h-12 w-full" />
          </div>
        ))}
      </Card>
      <Card size="lg" className="min-w-0 space-y-3">
        <SkeletonBar className="h-4 w-36" />
        <SkeletonBar className="h-3 w-64" />
        <div className="grid gap-3 pt-1 sm:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="grid gap-2">
              <SkeletonBar className="h-3 w-24" />
              <SkeletonBar className="h-6 w-16" />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

export function DataSourcesLoadingLayout() {
  return (
    <Card size="lg" className="min-w-0 space-y-4">
      <SkeletonBar className="h-4 w-36" />
      <SkeletonBar className="h-3 w-64" />
      <div className="divide-y divide-border-soft border-t border-border-soft">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-2.5">
              <SkeletonBar className="h-4 w-32" />
              <SkeletonBar radius="full" className="h-5 w-16" />
            </div>
            <SkeletonBar className="h-3 w-28" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function NotificationsLoadingLayout(): ReactNode {
  return (
    <>
      <Card size="lg" className="min-w-0 space-y-3">
        <SkeletonBar className="h-4 w-40" />
        <SkeletonBar className="h-3 w-64" />
        <SkeletonBar radius="full" className="h-5 w-32" />
        <div className="flex flex-wrap gap-2">
          <SkeletonBar className="h-8 w-28" />
          <SkeletonBar className="h-8 w-28" />
        </div>
        <SkeletonTableFrame
          columnSpecs={uniformSkeletonColumns(5, 180)}
          rows={4}
          density="standard"
        />
      </Card>
      <Card size="lg" className="min-w-0 space-y-5">
        <SkeletonBar className="h-4 w-44" />
        <SkeletonBar className="h-3 w-64" />
        {[0, 1].map((windowIdx) => (
          <div key={windowIdx} className="space-y-2">
            <SkeletonBar className="h-3 w-28" />
            <div className="overflow-hidden rounded-control border border-border bg-bg-elev">
              <div
                className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4"
                data-oss-notifications-window=""
              >
                {Array.from({ length: 8 }, (_, item) => (
                  <div key={item} className="grid gap-1.5 bg-bg-elev p-3">
                    <SkeletonBar className="h-3 w-20" />
                    <SkeletonBar className="h-5 w-12" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
        <div className="space-y-2">
          <SkeletonBar className="h-3 w-28" />
          <div className="overflow-hidden rounded-control border border-border bg-bg-elev">
            <div
              className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4"
              data-oss-notifications-evidence=""
            >
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="grid gap-1.5 bg-bg-elev p-3">
                  <SkeletonBar className="h-3 w-20" />
                  <SkeletonBar className="h-5 w-12" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <SkeletonTableFrame
          columnSpecs={uniformSkeletonColumns(4, 180)}
          rows={3}
          density="compact"
        />
        <SkeletonTableFrame
          columnSpecs={uniformSkeletonColumns(3, 180)}
          rows={3}
          density="compact"
        />
      </Card>
    </>
  );
}
