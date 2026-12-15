"use client";

import { filterChipStateClassName } from "@/components/ui/filter-chip-styles";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import type { GapPreset, HeadToHeadViewCounts } from "@/lib/competitors/head-to-head-view";
import type { CompetitorColumn, CompetitorPositionBucket } from "@/lib/competitors/types";
import { useTranslations } from "next-intl";

type HeadToHeadToolbarProps = {
  counts: HeadToHeadViewCounts;
  hasCompetitors: boolean;
  onPresetChange: (preset: GapPreset) => void;
  onResetPositionFilter?: () => void;
  onRivalChange: (domain: string) => void;
  onSearchChange: (value: string) => void;
  positionFilter?: CompetitorPositionBucket;
  preset: GapPreset;
  rivalColumns: readonly CompetitorColumn[];
  rivalDomain: string;
  search: string;
};

export function HeadToHeadToolbar({
  counts,
  hasCompetitors,
  onPresetChange,
  onResetPositionFilter,
  onRivalChange,
  onSearchChange,
  positionFilter = "all",
  preset,
  rivalColumns,
  rivalDomain,
  search,
}: Readonly<HeadToHeadToolbarProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const gapT = useTranslations("projectCompetitors.ui.gapToolbar");

  if (!hasCompetitors) return null;

  const rivalOptions = [
    { label: gapT("allRivals"), value: "" },
    ...rivalColumns.map((column) => ({
      label: column.label !== column.domain ? `${column.label} (${column.domain})` : column.domain,
      value: column.domain,
    })),
  ];

  const presets: Array<{ id: GapPreset; label: string }> = [
    { id: "all", label: t("gapFilterAll", { count: counts.all }) },
    { id: "quick_wins", label: gapT("quickWins", { count: counts.quick_wins }) },
    { id: "losing", label: gapT("gapFilterLosing", { count: counts.losing }) },
    { id: "missing", label: t("gapFilterMissing", { count: counts.missing }) },
    { id: "winning", label: gapT("gapFilterWinning", { count: counts.winning }) },
  ];

  const positionBlocksMissing =
    preset === "missing" && positionFilter !== "all" && counts.missing === 0;

  return (
    <div className="flex flex-col gap-2.5 border-t border-border bg-bg-elev px-4.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <ToolbarSearch
          className="min-w-[200px] flex-1 sm:max-w-[260px]"
          id="competitors-gap-search"
          label={gapT("searchPlaceholder")}
          onChange={onSearchChange}
          placeholder={gapT("searchPlaceholder")}
          value={search}
        />
        {rivalColumns.length > 0 ? (
          <MenuSelect
            ariaLabel={gapT("rivalFocusAria")}
            onChange={onRivalChange}
            options={rivalOptions}
            size="toolbar"
            triggerClassName="max-w-[240px]"
            value={rivalDomain}
          />
        ) : null}
        <fieldset
          aria-label={t("gapFilterAria")}
          className="m-0 flex flex-wrap gap-1.5 border-0 p-0"
        >
          {presets.map((option) => (
            <button
              aria-pressed={preset === option.id}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors ${filterChipStateClassName(
                preset === option.id,
              )}`}
              key={option.id}
              onClick={() => onPresetChange(option.id)}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </fieldset>
      </div>
      {positionBlocksMissing && onResetPositionFilter ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <span>
            {gapT("positionBlocksMissingHint", {
              position: positionFilter === "top3" ? t("positionTop3") : t("positionTop10"),
            })}
          </span>
          <button
            className="font-semibold text-accent-text hover:underline"
            onClick={onResetPositionFilter}
            type="button"
          >
            {gapT("resetPositionFilter")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
