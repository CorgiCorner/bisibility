"use client";

// Skeleton for /app/settings/audit. Mirrors AuditLogView: one card containing the filter
// toolbar and append-only log grid, followed by the retention footer line.

import { PageContent } from "@/components/shell/PageContent";
import { LoadingRegion } from "@/components/ui/LoadingSkeleton";
import { cn } from "@/lib/ui/cn";
import { useTranslations } from "next-intl";

function Bar({ className }: Readonly<{ className?: string }>) {
  return (
    <div className={cn("motion-safe:animate-pulse rounded-control bg-bg-sunken", className)} />
  );
}

const selectKeys = ["date", "event", "actor", "status"] as const;
const headerKeys = ["h1", "h2", "h3", "h4", "h5"] as const;
const rowKeys = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"] as const;
const rowGrid =
  "grid grid-cols-[minmax(132px,0.9fr)_minmax(148px,1.2fr)_minmax(168px,1.4fr)_minmax(72px,0.6fr)_minmax(72px,0.6fr)] items-center gap-4";

export default function AuditLoading() {
  const t = useTranslations("shared");
  return (
    <PageContent variant="analytics">
      <LoadingRegion
        statusText={t("businessLocations.loading")}
        contentClassName="flex flex-col gap-3.5"
      >
        <div className="overflow-hidden rounded-card border border-border bg-bg-elev">
          <div className="border-b border-border px-4 py-3.5">
            <div className="grid gap-3 xl:flex xl:items-center xl:justify-between">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-[7px]">
                <Bar className="h-8.5 w-full max-w-[240px] flex-1" />
                {selectKeys.map((key) => (
                  <Bar className="h-8.5 w-[118px]" key={key} />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                <Bar className="h-3 w-[72px]" />
                <Bar className="h-8.5 w-[100px]" />
              </div>
            </div>
          </div>
          <div className="flex h-[min(614px,calc(100dvh-260px))] min-h-[360px] min-w-0 flex-col overflow-hidden">
            <div
              className={cn(
                rowGrid,
                "h-[42px] shrink-0 border-b border-border bg-table-header-bg px-4",
              )}
            >
              {headerKeys.map((key) => (
                <div className="h-2.5 w-16 rounded-control bg-border" key={key} />
              ))}
            </div>
            <div className="min-w-0 flex-1 overflow-hidden">
              {rowKeys.map((key) => (
                <div
                  className={cn(
                    rowGrid,
                    "min-h-[68px] items-center border-b border-border px-4 py-3",
                  )}
                  key={key}
                >
                  <Bar className="h-3 w-[120px]" />
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Bar className="h-[26px] w-[26px] shrink-0 rounded-control" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Bar className="h-3 w-[72%]" />
                      <Bar className="h-2.5 w-[52%]" />
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <Bar className="h-3 w-[64%]" />
                    <Bar className="h-2.5 w-[40%]" />
                  </div>
                  <Bar className="h-5 w-[64px] rounded-full" />
                  <Bar className="h-5 w-[56px] rounded-full" />
                </div>
              ))}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
              <Bar className="h-3 w-[160px]" />
              <div className="flex items-center gap-2">
                <Bar className="h-7 w-7" />
                <Bar className="h-7 w-7" />
                <Bar className="h-7 w-7" />
                <Bar className="h-7 w-7" />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <Bar className="h-3 w-[240px]" />
          <Bar className="h-3 w-[170px]" />
        </div>
      </LoadingRegion>
    </PageContent>
  );
}
