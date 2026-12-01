"use client";

import type { LocalizedKeywordFilterChip } from "@/components/keywords/filters/keyword-filter-presentation";
import { Button } from "@/components/ui/Button";
import type {
  DataTableColumn,
  DataTableDensity,
} from "@/components/ui/data-table/data-table-types";
import { Pill } from "@/components/ui/Pill";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import { useScrollEdges } from "@/components/ui/use-scroll-edges";
import type { KeywordRow } from "@/lib/queries/keywords";
import { XIcon as X } from "@phosphor-icons/react/dist/csr/X";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { KeywordsToolbarActions } from "./KeywordsToolbarActions";
import "./KeywordsToolbarActions.module.css";

type KeywordsFilterBarProps = {
  columnOrder?: readonly string[];
  columnSizing: Record<string, number>;
  columns: readonly DataTableColumn<KeywordRow>[];
  columnVisibility: Record<string, boolean>;
  density: DataTableDensity;
  filterChips: LocalizedKeywordFilterChip[];
  filterCount: number;
  id: string;
  onClearFilters: () => void;
  onColumnSizingChange: (next: Record<string, number>) => void;
  onColumnOrderChange?: (next: readonly string[]) => void;
  onColumnVisibilityChange: (next: Record<string, boolean>) => void;
  onDensityChange: (density: DataTableDensity) => void;
  exportDisabled?: boolean;
  onOpenExport: () => void;
  onOpenFilters: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  onRemoveFilter: (key: string) => void;
  onSearchChange: (value: string) => void;
  onSearchCommit?: () => void;
  savedViewControl?: ReactNode;
  searchValue: string;
  scopeChip?: ReactNode;
};

export function KeywordsFilterBar({
  columnOrder,
  columnSizing,
  columns,
  columnVisibility,
  density,
  filterChips,
  filterCount,
  id,
  onClearFilters,
  onColumnSizingChange,
  onColumnOrderChange,
  onColumnVisibilityChange,
  onDensityChange,
  exportDisabled,
  onOpenExport,
  onOpenFilters,
  onRefresh,
  refreshing = false,
  onRemoveFilter,
  onSearchChange,
  onSearchCommit,
  savedViewControl,
  searchValue,
  scopeChip,
}: Readonly<KeywordsFilterBarProps>) {
  const t = useTranslations("projectRankTracker.list.filterBar");
  const { edges, setScroller: setChipsRow } = useScrollEdges();
  const hasFilters = filterCount > 0 || Boolean(searchValue.trim());

  return (
    <div className="@container px-4 py-3" data-keywords-toolbar="">
      <div className="flex flex-wrap items-center gap-2" data-keywords-toolbar-row="">
        {savedViewControl ? (
          <span className="inline-flex min-w-0 max-w-full [&_button]:max-w-full">
            {savedViewControl}
          </span>
        ) : null}
        <ToolbarSearch
          variant="outlined"
          className="keyword-toolbar-search min-w-0 flex-1 basis-44"
          id="keywords-filter"
          label={t("searchKeywords")}
          onChange={onSearchChange}
          onSubmit={onSearchCommit}
          placeholder={t("searchPlaceholder")}
          value={searchValue}
        />
        <KeywordsToolbarActions
          columnOrder={columnOrder}
          columnSizing={columnSizing}
          columns={columns}
          columnVisibility={columnVisibility}
          density={density}
          filterCount={filterCount}
          id={id}
          onColumnSizingChange={onColumnSizingChange}
          onColumnOrderChange={onColumnOrderChange}
          onColumnVisibilityChange={onColumnVisibilityChange}
          onDensityChange={onDensityChange}
          exportDisabled={exportDisabled}
          onOpenExport={onOpenExport}
          onOpenFilters={onOpenFilters}
          onRefresh={onRefresh}
          refreshing={refreshing}
        />
      </div>
      {hasFilters || scopeChip ? (
        <div className="relative mt-3 min-w-0">
          <div
            className="flex min-h-7 min-w-0 items-center gap-2 overflow-x-auto px-1 py-1 [&>*]:shrink-0"
            data-keywords-filter-chips=""
            ref={setChipsRow}
          >
            {hasFilters ? (
              <span className="mr-1 font-sans tabular-nums text-[10px] font-semibold uppercase tracking-[0.6px] text-fg-muted">
                {t("activeFilters")}
              </span>
            ) : null}
            {scopeChip}
            {filterChips.map((chip) => (
              <Pill
                active
                aria-label={t("removeFilter", { filter: chip.label })}
                key={chip.key}
                onClick={() => onRemoveFilter(chip.key)}
                size="sm"
              >
                {chip.label}
                <X aria-hidden size={11} weight="regular" />
              </Pill>
            ))}
            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("clearAllAriaLabel")}
                onClick={onClearFilters}
                type="button"
              >
                {t("clearAll")}
              </Button>
            ) : null}
          </div>
          {edges.start ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-bg-elev to-transparent"
              data-filter-fade="start"
            />
          ) : null}
          {edges.end ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-bg-elev to-transparent"
              data-filter-fade="end"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
