// Skeleton for /app/rank-tracker. Mirrors the compact scope, saved-view, filter toolbar,
// and viewport-sized keyword table.

import { KeywordTableViewportFrame } from "@/components/keywords/grid/KeywordTableViewportFrame";
import { PageContent } from "@/components/shell/PageContent";
import { TableFooter } from "@/components/ui/data-table/DataTableFooter";
import { tableHeaderClassName } from "@/components/ui/table-header-styles";
import { cn } from "@/lib/ui/cn";
import "@/components/keywords/grid/KeywordsToolbarActions.module.css";

function Bar({ className }: Readonly<{ className?: string }>) {
  return <div className={cn("animate-pulse rounded-control bg-bg-sunken", className)} />;
}

const headerKeys = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"] as const;
const rowKeys = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"] as const;
const rowGrid = "grid grid-cols-[28px_minmax(0,2.4fr)_repeat(5,minmax(0,1fr))] items-center gap-3";

export default function KeywordsLoading() {
  return (
    <PageContent aria-hidden>
      <div className="grid gap-4">
        <div className="flex gap-1 border-b border-border" data-loading-tracker-tabs>
          {["w-12", "w-10"].map((labelWidth) => (
            <div className="flex min-h-13 items-end px-3.5 pb-2.25" key={labelWidth}>
              <div className="flex items-center gap-2">
                <Bar className={cn("h-3", labelWidth)} />
                <Bar className="size-5" />
              </div>
            </div>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-loading-report-scope>
          <Bar className="h-8.5 w-44" />
          <Bar className="h-8.5 w-44" />
          <Bar className="h-8.5 w-28" />
        </div>
        <div className="overflow-hidden rounded-card border border-border bg-bg-elev">
          <div className="@container px-4 py-3" data-keywords-toolbar="">
            <div className="flex flex-wrap items-center gap-2">
              <Bar className="h-8.5 w-30" />
              <Bar className="keyword-toolbar-search h-8.5 min-w-0 flex-1 basis-44" />
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Bar className="h-8.5 w-17" />
                <Bar className="h-8.5 w-19" />
                <Bar className="size-8.5" />
              </div>
            </div>
          </div>
          <KeywordTableViewportFrame className="flex flex-col" testId="keywords-loading-viewport">
            <div className="min-h-0 min-w-[1080px] flex-1 overflow-hidden">
              <div className={cn(tableHeaderClassName, rowGrid, "h-10.5 px-4")}>
                {headerKeys.map((key) => (
                  <div className="h-2.5 w-12 rounded bg-border" key={key} />
                ))}
              </div>
              {rowKeys.map((key) => (
                <div className={cn(rowGrid, "border-b border-border px-4 py-3.5")} key={key}>
                  <Bar className="h-4 w-4 rounded" />
                  <Bar className="h-3.5 w-[72%]" />
                  <Bar className="h-3.5 w-10" />
                  <Bar className="h-3.5 w-12" />
                  <Bar className="h-5 w-16 rounded-control" />
                  <Bar className="h-3.5 w-12" />
                  <Bar className="h-3.5 w-14" />
                </div>
              ))}
            </div>
            <TableFooter className="justify-end">
              <Bar className="h-3.5 w-20" />
              <div className="flex gap-1">
                <Bar className="size-7.5" />
                <Bar className="size-7.5" />
              </div>
            </TableFooter>
          </KeywordTableViewportFrame>
        </div>
      </div>
    </PageContent>
  );
}
