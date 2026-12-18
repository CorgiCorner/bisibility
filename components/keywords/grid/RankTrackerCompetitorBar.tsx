"use client";

import { MenuSelect } from "@/components/ui/MenuSelect";
import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import {
  filterRankTrackerRowsByCompare,
  type RankTrackerCompareFilter,
  type RankTrackerCompetitorComparison,
  type RankTrackerCompetitorOption,
  summarizeCompareRows,
} from "@/lib/queries/rank-tracker-competitor-compare-model";
import { appPath } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

export function useRankTrackerCompare(
  rows: MarketGridViewRow[],
  options: readonly RankTrackerCompetitorOption[] | undefined,
  comparison: RankTrackerCompetitorComparison | null | undefined,
  disabled: boolean,
  basePath: string,
  projectId: string,
) {
  const [compareFilter, setCompareFilter] = useState<RankTrackerCompareFilter>("all");
  const showCompareBar = !disabled && (options?.length ?? 0) > 0;
  const visibleRows = useMemo(
    () => (showCompareBar ? filterRankTrackerRowsByCompare(rows, compareFilter, comparison) : rows),
    [compareFilter, comparison, rows, showCompareBar],
  );
  return {
    compareFilter,
    showCompareBar,
    visibleRows,
    barProps: {
      activeFilter: compareFilter,
      basePath,
      comparison: comparison ?? null,
      onFilterChange: setCompareFilter,
      options: options ?? [],
      projectId,
      rows,
    },
  };
}

export function RankTrackerCompetitorBar({
  activeFilter,
  basePath,
  comparison,
  onFilterChange,
  options,
  projectId,
  rows,
}: Readonly<{
  activeFilter: RankTrackerCompareFilter;
  basePath: string;
  comparison: RankTrackerCompetitorComparison | null;
  onFilterChange: (filter: RankTrackerCompareFilter) => void;
  options: readonly RankTrackerCompetitorOption[];
  projectId: string;
  rows: readonly MarketGridViewRow[];
}>) {
  const t = useTranslations("projectRankTracker.competitorCompare");
  const format = useFormatter();
  const router = useRouter();
  const searchParams = useSearchParams();

  const selectOptions = useMemo(
    () => [
      { label: t("none"), value: "" },
      ...options.map((competitor) => ({
        label:
          competitor.label && competitor.label !== competitor.domain
            ? `${competitor.label} (${competitor.domain})`
            : competitor.domain,
        value: competitor.publicId,
      })),
    ],
    [options, t],
  );

  const summary = useMemo(
    () => (comparison ? summarizeCompareRows(rows, comparison) : null),
    [comparison, rows],
  );

  function handleSelect(nextPublicId: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (nextPublicId) {
      next.set("compare", nextPublicId);
    } else {
      next.delete("compare");
    }
    const query = next.toString();
    onFilterChange("all");
    router.replace(query ? `${basePath}?${query}` : basePath);
  }

  const filterButtons: { id: RankTrackerCompareFilter; label: string }[] = summary
    ? [
        { id: "all", label: t("filterAll", { count: format.number(summary.total) }) },
        { id: "outranks", label: t("filterOutranks", { count: format.number(summary.outranks) }) },
        {
          id: "rival_only",
          label: t("filterRivalOnly", { count: format.number(summary.rivalOnly) }),
        },
        { id: "you_lead", label: t("filterYouLead", { count: format.number(summary.youLead) }) },
      ]
    : [];

  return (
    <div
      aria-label={t("barAria")}
      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-bg-subtle px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <MenuSelect
          ariaLabel={t("selectAria")}
          leadingLabel={t("compareLabel")}
          onChange={handleSelect}
          options={selectOptions}
          size="toolbar"
          value={comparison?.competitor.publicId ?? ""}
        />
        {comparison ? (
          <fieldset
            className="m-0 flex flex-wrap items-center gap-1 border-0 p-0"
            aria-label={t("filterAria")}
          >
            {filterButtons.map((item) => {
              const active = activeFilter === item.id;
              return (
                <button
                  key={item.id}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11.5px] leading-4 transition-colors",
                    active
                      ? "border-border bg-bg-elevated font-medium text-fg shadow-xs"
                      : "border-transparent bg-transparent text-fg-muted hover:border-border hover:text-fg",
                  )}
                  onClick={() => onFilterChange(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              );
            })}
          </fieldset>
        ) : null}
      </div>
      {comparison ? (
        <Link
          className="inline-flex items-center gap-1 text-xs font-medium text-accent-text hover:underline"
          href={`${appPath(projectId, "competitors")}?tab=gap&view=&rival=${encodeURIComponent(comparison.competitor.domain)}`}
        >
          {t("openKeywordGap")}
          <ArrowUpRight aria-hidden size={12} weight="regular" />
        </Link>
      ) : null}
    </div>
  );
}
