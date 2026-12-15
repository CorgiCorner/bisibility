"use client";

import { Card } from "@/components/ui/Card";
import type { DataTableSort } from "@/components/ui/data-table/data-table-types";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { TableSortButton } from "@/components/ui/TableSortButton";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import {
  buildGapUrlWithFilters,
  type GapPreset,
  type GapSortDir,
  type GapSortKey,
  headToHeadGridTemplate,
  parseGapPreset,
  projectHeadToHeadRows,
} from "@/lib/competitors/head-to-head-view";
import type { CompetitorMarket, CompetitorPositionBucket } from "@/lib/competitors/types";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { UploadSimpleIcon as UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { HeadToHeadTableRow } from "./HeadToHeadTableRow";
import { HeadToHeadToolbar } from "./HeadToHeadToolbar";

type HeadToHeadTableProps = {
  initialOutcome?: string | null;
  initialQuery?: string | null;
  initialRival?: string | null;
  market: CompetitorMarket;
  onExport: (rows?: CompetitorMarket["rows"]) => void;
  onResetPositionFilter?: () => void;
  positionFilter?: CompetitorPositionBucket;
  projectRef?: ProjectRef;
};

const ROW_PAGE_SIZE = 100;

export function HeadToHeadTable({
  initialOutcome,
  initialQuery,
  initialRival,
  market,
  onExport,
  onResetPositionFilter,
  positionFilter = "all",
  projectRef,
}: Readonly<HeadToHeadTableProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const gapT = useTranslations("projectCompetitors.ui.gapToolbar");

  const initialRivalDomain = useMemo(() => {
    if (!initialRival) return "";
    const matched = market.columns
      .slice(1)
      .find((col) => col.id === initialRival || col.domain === initialRival);
    return matched?.domain ?? "";
  }, [initialRival, market.columns]);

  const [expanded, setExpanded] = useState(false);
  const [preset, setPreset] = useState<GapPreset>(() => parseGapPreset(initialOutcome));
  const [rivalDomain, setRivalDomain] = useState<string>(initialRivalDomain);
  const [search, setSearch] = useState<string>(initialQuery ?? "");
  const [sortKey, setSortKey] = useState<GapSortKey>("volume");
  const [sortDir, setSortDir] = useState<GapSortDir>("desc");
  const [visibleRows, setVisibleRows] = useState(ROW_PAGE_SIZE);

  const hasCompetitors = market.columns.length > 1;
  const hiddenCount = Math.max(0, market.columns.length - 4);
  const columns = useMemo(() => {
    const base = expanded ? market.columns : market.columns.slice(0, 4);
    if (!rivalDomain || base.some((column) => column.domain === rivalDomain)) return base;
    const focused = market.columns.find((column) => column.domain === rivalDomain);
    return focused ? [base[0], focused, ...base.slice(1)] : base;
  }, [expanded, market.columns, rivalDomain]);

  const projection = useMemo(
    () =>
      projectHeadToHeadRows(market.rows, market.columns, {
        preset,
        rivalDomain: rivalDomain || null,
        search,
        sortDir,
        sortKey,
      }),
    [market.columns, market.rows, preset, rivalDomain, search, sortDir, sortKey],
  );

  const showBestRivalCol = hasCompetitors && !rivalDomain && hiddenCount > 0;
  const gridTemplateColumns = headToHeadGridTemplate(columns.length, {
    showActions: Boolean(projectRef),
    showBestRivalCol,
  });

  const rows = projection.rows.slice(0, visibleRows);
  const hiddenRowCount = projection.rows.length - rows.length;
  const sorting: DataTableSort = { direction: sortDir, field: sortKey };
  function syncUrl(next: { outcome: GapPreset; q: string; rival: string }) {
    if (!projectRef || typeof window === "undefined") return;
    window.history.replaceState(
      null,
      "",
      buildGapUrlWithFilters(window.location.pathname, window.location.search, next),
    );
  }

  function handleSortChange(next: DataTableSort | null) {
    if (!next) {
      setSortKey("volume");
      setSortDir("desc");
      return;
    }
    setSortKey(next.field as GapSortKey);
    setSortDir(next.direction);
  }

  const emptyCopy =
    (preset !== "all" || search.trim() || rivalDomain) && market.rows.length > 0
      ? t("headToHeadFilteredEmpty")
      : market.dataState === "filter_excludes_all"
        ? t("headToHeadFilteredEmpty")
        : market.dataState === "no_completed_checks"
          ? t("headToHeadNoChecks")
          : t("headToHeadEmpty");

  return (
    <Card className="overflow-hidden p-0" size="md">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 px-4.5 py-[15px]",
          !hasCompetitors && "border-b border-border",
        )}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <SectionTitle>{t("sharedKeywordsHeadToHead")}</SectionTitle>
          <p className="m-0 font-sans tabular-nums text-[11px] text-fg-muted">
            {t("headToHeadScope", {
              device: market.device === "mobile" ? t("mobile") : t("desktop"),
              language: market.languageLabel,
              location: market.location,
              shared: market.sharedKeywordCount,
              tracked: market.trackedKeywordCount,
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hiddenCount > 0 ? (
            <button
              className="inline-flex min-h-8 items-center rounded-control border border-border-control bg-bg-elev px-3 text-xs font-semibold text-fg-muted hover:border-border-control-hover hover:text-accent-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
              onClick={() => setExpanded((value) => !value)}
              type="button"
            >
              {expanded ? t("showTopCompetitors") : t("showMorePositive", { count: hiddenCount })}
            </button>
          ) : null}
          <button
            className="inline-flex min-h-8 items-center gap-1.5 rounded-control border border-border-control bg-bg-elev px-3 text-xs font-semibold text-fg-muted outline-none transition-colors hover:border-border-control-hover hover:text-accent-text focus-visible:border-accent focus-visible:text-accent-text"
            onClick={() => onExport(projection.rows)}
            type="button"
          >
            <UploadSimple weight="regular" aria-hidden size={13} />
            {t("export")}
          </button>
        </div>
      </div>

      {!hasCompetitors ? (
        <div className="bg-bg-sunken px-4.5 py-3 font-sans tabular-nums text-[10.5px] text-fg-muted">
          {t("addCompetitorHeadToHead")}
        </div>
      ) : market.rows.length > 0 ? (
        <HeadToHeadToolbar
          counts={projection.counts}
          hasCompetitors={hasCompetitors}
          onPresetChange={(next) => {
            setPreset(next);
            setVisibleRows(ROW_PAGE_SIZE);
            syncUrl({ outcome: next, q: search, rival: rivalDomain });
          }}
          onResetPositionFilter={onResetPositionFilter}
          onRivalChange={(domain) => {
            setRivalDomain(domain);
            setVisibleRows(ROW_PAGE_SIZE);
            syncUrl({ outcome: preset, q: search, rival: domain });
          }}
          onSearchChange={(next) => {
            setSearch(next);
            setVisibleRows(ROW_PAGE_SIZE);
            syncUrl({ outcome: preset, q: next, rival: rivalDomain });
          }}
          positionFilter={positionFilter}
          preset={preset}
          rivalColumns={market.columns.slice(1)}
          rivalDomain={rivalDomain}
          search={search}
        />
      ) : null}

      <div className="overflow-x-auto">
        <div className="min-w-[780px]">
          <div
            className={cn(
              tableHeaderBorderClassName,
              "grid items-center gap-x-2.5 bg-bg-sunken px-4.5 py-2.5 font-sans tabular-nums text-[10px] uppercase text-fg-muted",
            )}
            data-table-header-border="header"
            style={{ gridTemplateColumns }}
          >
            <TableSortButton
              field="keyword"
              label={t("keyword")}
              onSortingChange={handleSortChange}
              sorting={sorting}
            />
            <TableSortButton
              align="end"
              descendingFirst
              field="volume"
              label={gapT("volume")}
              onSortingChange={handleSortChange}
              sorting={sorting}
            />
            {columns.map((column, index) => {
              const focused = Boolean(rivalDomain && column.domain === rivalDomain);
              if (index === 0) {
                return (
                  <TableSortButton
                    field="own"
                    key={column.domain}
                    label={column.label}
                    onSortingChange={handleSortChange}
                    sorting={sorting}
                  />
                );
              }
              return projectRef ? (
                <Link
                  className={cn(
                    "inline-flex min-w-0 items-center gap-1 text-inherit hover:text-accent-text hover:underline",
                    focused && "rounded-control bg-bg-subtle px-1.5 py-0.5 text-fg",
                  )}
                  href={`${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(column.domain)}`}
                  key={column.domain}
                  title={t("inspectDomainOverview", { domain: column.domain })}
                >
                  <span className="truncate">{column.label}</span>
                  <ArrowUpRight aria-hidden className="shrink-0" size={10} weight="regular" />
                </Link>
              ) : (
                <span
                  className={cn(
                    "truncate",
                    focused && "rounded-control bg-bg-subtle px-1.5 py-0.5 text-fg",
                  )}
                  key={column.domain}
                >
                  {column.label}
                </span>
              );
            })}
            {showBestRivalCol ? (
              <TableSortButton
                field="bestRival"
                label={gapT("bestRival")}
                onSortingChange={handleSortChange}
                sorting={sorting}
              />
            ) : null}
            <TableSortButton
              align="end"
              field="gap"
              label={t("gap")}
              onSortingChange={handleSortChange}
              sorting={sorting}
            />
            {projectRef ? <span className="sr-only">{t("actions")}</span> : null}
          </div>

          {rows.map((row, index) => (
            <HeadToHeadTableRow
              columns={columns}
              gridTemplateColumns={gridTemplateColumns}
              isLast={index === rows.length - 1}
              key={row.id}
              projectRef={projectRef}
              rivalDomain={rivalDomain}
              row={row}
              showBestRivalCol={showBestRivalCol}
            />
          ))}
          {projection.rows.length === 0 ? (
            <div className="px-4.5 py-5 text-[13px] text-fg-muted">{emptyCopy}</div>
          ) : null}
          {hiddenRowCount > 0 ? (
            <div className="flex items-center justify-between gap-3 px-4.5 py-3 text-xs text-fg-muted">
              <span>
                {t("showingKeywords", { count: rows.length, total: projection.rows.length })}
              </span>
              <button
                className="inline-flex min-h-8 items-center rounded-control border border-border-control bg-bg-elev px-3 font-semibold text-fg-muted hover:border-border-control-hover hover:text-accent-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
                onClick={() => setVisibleRows((count) => count + ROW_PAGE_SIZE)}
                type="button"
              >
                {t("showMore", { count: Math.min(ROW_PAGE_SIZE, hiddenRowCount) })}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
