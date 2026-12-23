"use client";
import { PageContent } from "@/components/shell/PageContent";
import { LoadingStatus } from "@/components/ui/LoadingStatus";
import { pricingTriggerClassName } from "@/components/ui/PricingPopover";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import { cn } from "@/lib/ui/cn";
import { BinocularsIcon } from "@phosphor-icons/react/dist/csr/Binoculars";
import { useTranslations } from "next-intl";
import { ResearchIdleLoading } from "./ResearchIdleLoading";

function Bar({ className }: Readonly<{ className?: string }>) {
  return (
    <div className={cn("motion-safe:animate-pulse rounded-control bg-bg-sunken", className)} />
  );
}

const tableHeaderKeys = [
  "select",
  "keyword",
  "volume",
  "weak-spots",
  "trend",
  "difficulty",
  "cpc",
  "intent",
  "source",
] as const;
const tableRowKeys = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"] as const;
const tableGrid =
  "grid grid-cols-[50px_minmax(210px,1.5fr)_92px_172px_102px_68px_78px_96px_104px] items-center";

function SearchCardLoading() {
  const t = useTranslations("projectResearch.search");
  return (
    <div className="min-w-0 rounded-card border border-border bg-bg-elev p-4 sm:p-5">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start">
        <Bar className="min-h-10 max-sm:min-h-11 flex-1 rounded-control md:min-w-[240px]" />
        <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_132px_132px] md:basis-full min-[1280px]:contents">
          <Bar className="col-span-2 h-10 max-sm:h-11 sm:col-span-1 min-[1280px]:w-[230px]" />
          <Bar className="h-10 max-sm:h-11 sm:w-[132px]" />
          <Bar className="h-10 max-sm:h-11 sm:w-[132px]" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Bar className="h-5 w-9 rounded-full" />
          <span className="text-[12.5px] opacity-40">{t("clickstream")}</span>
          <Bar className="size-6 rounded-full" />
        </div>
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-4">
          <span className={`${pricingTriggerClassName} px-1.5 py-px`}>{t("pricing")}</span>
          <Bar className="h-10 max-sm:h-11 w-[216px]" />
        </div>
      </div>
    </div>
  );
}

function IdleStateLoading() {
  const t = useTranslations("projectResearch.state");
  return (
    <ResearchIdleLoading
      icon={BinocularsIcon}
      title={t("idleTitle")}
      bullets={[t("idleBulletProvider"), t("idleBulletCache"), t("idleBulletGrouping")]}
    />
  );
}

function ResultsTableLoading() {
  return (
    <div className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
        <Bar className="h-8 w-[86px]" />
        <Bar className="h-3 w-[210px]" />
        <Bar className="ml-auto h-8 w-[84px]" />
      </div>
      <div className="min-w-0 overflow-x-auto">
        <div className="min-w-[1102px]">
          <div
            className={cn(tableHeaderBorderClassName, tableGrid, "h-[42px] bg-bg-sunken px-2")}
            data-table-header-border="header"
          >
            {tableHeaderKeys.map((key, index) => (
              <Bar
                className={cn(
                  "h-2.5 bg-border",
                  index === 0 ? "w-4" : index === 1 ? "w-[82px]" : "w-11",
                )}
                key={key}
              />
            ))}
          </div>
          {tableRowKeys.map((key, rowIndex) => (
            <div className={cn(tableGrid, "h-[54px] border-b border-border px-2")} key={key}>
              <Bar className="size-4 rounded-control" />
              <Bar className={cn("h-3.5", rowIndex % 2 === 0 ? "w-[72%]" : "w-[58%]")} />
              <Bar className="h-3 w-12" />
              <Bar className="h-5 w-[118px] rounded-full" />
              <Bar className="h-6 w-[74px]" />
              <Bar className="h-6 w-10 rounded-full" />
              <Bar className="h-3 w-11" />
              <Bar className="h-6 w-16 rounded-full" />
              <Bar className="h-6 w-[74px]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ResultsDetailLoading() {
  return (
    <div className="min-w-0 rounded-card border border-border bg-bg-elev p-5 lg:self-start">
      <Bar className="h-2.5 w-[92px]" />
      <Bar className="mt-2 h-5 w-[210px]" />
      <Bar className="mt-4 h-3 w-[76%]" />
      <div className="mt-5 border-t border-border pt-4">
        <Bar className="h-2.5 w-[108px]" />
        <div className="mt-3 grid gap-2">
          <Bar className="h-10 w-full" />
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(150px,1fr)] gap-2">
            <Bar className="h-10 w-full" />
            <Bar className="h-10 w-full" />
          </div>
        </div>
        <Bar className="mt-3 h-3 w-[88%]" />
        <Bar className="mt-2 h-3 w-[62%]" />
        <Bar className="mt-3 h-9 w-full" />
      </div>
    </div>
  );
}

export function ResearchResultsLoading({ ariaLabel }: Readonly<{ ariaLabel: string }>) {
  return (
    <div className="min-w-0">
      <LoadingStatus text={ariaLabel} />
      <section
        aria-label={ariaLabel}
        aria-busy="true"
        className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]"
      >
        <div aria-hidden="true" className="contents" inert>
          <ResultsTableLoading />
          <ResultsDetailLoading />
        </div>
      </section>
    </div>
  );
}

export function ResearchPageLoading({ variant }: Readonly<{ variant?: "analytics" | "section" }>) {
  return (
    <PageContent variant={variant}>
      <LoadingStatus />
      <div aria-busy="true" className="min-w-0">
        <div aria-hidden="true" className="grid gap-4" inert>
          <SearchCardLoading />
          <IdleStateLoading />
        </div>
      </div>
    </PageContent>
  );
}
