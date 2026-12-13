"use client";

import { useSearchInsightsDrawerHandlers } from "@/components/search-insights/drawers/useDrawerHandlers";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type {
  DataTableColumn,
  DataTableRowBase,
  DataTableSort,
} from "@/components/ui/data-table/data-table-types";
import { Input } from "@/components/ui/Input";
import { PillBadge } from "@/components/ui/Pill";
import {
  AI_SEARCH_SIGNALS,
  type AiSearchPageRow,
  type AiSearchSignal,
  aiSignalCounts,
} from "@/lib/search-insights/queries/ai-search-model";
import { pagePath } from "@/lib/search-insights/queries/top-rows-model";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { AiSearchSignalFilter, signalLabel } from "./AiSearchSignalFilter";

type Format = ReturnType<typeof useFormatter>;
type Translate = ReturnType<typeof useTranslations<"projectSearchInsights.aiSearch">>;
type MetricRow = DataTableRowBase & { clicks: number; ctr: number | null; impressions: number };
type PageRow = AiSearchPageRow & DataTableRowBase;

function percent(format: Format, value: number, signed = false) {
  return format.number(value, {
    maximumFractionDigits: 2,
    signDisplay: signed ? "exceptZero" : "auto",
    style: "percent",
  });
}

export function aiSearchMetricColumns<Row extends MetricRow>(
  t: Translate,
  format: Format,
  sortable = false,
): DataTableColumn<Row>[] {
  const labels = {
    clicks: t("colClicks"),
    ctr: t("colCtr"),
    impressions: t("colImpressions"),
  };
  return (["clicks", "impressions", "ctr"] as const).map((field) => ({
    accessorFn: (row) => row[field] ?? undefined,
    cell: ({ row }) => {
      const value = row.original[field];
      return value === null
        ? null
        : field === "ctr"
          ? percent(format, value)
          : format.number(value);
    },
    header: labels[field],
    id: field,
    meta: { align: "end", sortable },
    size: field === "impressions" ? 150 : 85,
  }));
}

const PAGE_SIZE = 20;
const defaultSorting = { direction: "desc", field: "clicks" } satisfies DataTableSort;

export function AiSearchPagesTable({
  pages,
  pagesReady,
  showWebShare,
}: Readonly<{
  pages: readonly AiSearchPageRow[];
  pagesReady: boolean;
  showWebShare: boolean;
}>) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const drawer = useSearchInsightsDrawerHandlers();
  const [filter, setFilter] = useState("");
  const [signal, setSignal] = useState<AiSearchSignal | "all">("all");
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<DataTableSort>(defaultSorting);
  const search = filter.trim().toLowerCase();
  const rows = pages.flatMap((row) =>
    (signal === "all" || row.signal === signal) && row.page.toLowerCase().includes(search)
      ? [{ ...row, id: row.page }]
      : [],
  );

  const columns: DataTableColumn<PageRow>[] = [
    {
      cell: ({ row }) => (
        <span className="block truncate text-ui-caption" title={row.original.page}>
          {pagePath(row.original.page)}
        </span>
      ),
      header: t("colPage"),
      id: "page",
      meta: { flex: 1 },
      minSize: 160,
      size: 180,
    },
    ...aiSearchMetricColumns<PageRow>(t, format, true),
    ...(showWebShare
      ? [
          {
            accessorFn: (row) => row.shareOfWebClicks ?? undefined,
            cell: ({ row }) =>
              row.original.shareOfWebClicks == null
                ? null
                : percent(format, row.original.shareOfWebClicks),
            header: t("colWebShare"),
            id: "webShare",
            meta: { align: "end", sortable: true },
            size: 180,
          } satisfies DataTableColumn<PageRow>,
        ]
      : []),
    {
      accessorFn: (row) => row.clickChange ?? undefined,
      cell: ({ row }) => {
        const value = row.original.clickChange;
        return value == null ? null : percent(format, value, true);
      },
      header: t("colChange"),
      id: "change",
      meta: { align: "end", sortable: true },
      size: 170,
    },
    {
      cell: ({ row }) =>
        row.original.signal ? <PillBadge>{signalLabel(t, row.original.signal)}</PillBadge> : null,
      header: t("colSignal"),
      id: "signal",
      size: 130,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        className="flex min-w-0 flex-wrap items-center justify-between gap-2"
        data-ai-search-page-toolbar=""
      >
        <AiSearchSignalFilter
          counts={aiSignalCounts(pages)}
          onChange={(next) => {
            setSignal(next);
            setPage(1);
          }}
          signals={AI_SEARCH_SIGNALS}
          total={pages.length}
          value={signal}
        />
        <Input
          aria-label={t("filterPages")}
          className="min-w-0 sm:w-56"
          density="compact"
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}
          placeholder={t("filterPages")}
          type="search"
          value={filter}
        />
      </div>
      {pagesReady ? null : <p className="m-0 text-ui-caption text-fg-muted">{t("pagesPending")}</p>}
      {pagesReady || pages.length > 0 ? (
        <DataTable
          ariaLabel={t("tabPages")}
          columns={columns}
          density="compact"
          emptyState={<p className="m-0 px-3 py-6 text-ui-body text-fg-muted">{t("pagesEmpty")}</p>}
          id="ai-search-pages"
          onPaginationChange={({ page }) => setPage(page)}
          onRowClick={(row) => drawer.openPage({ path: pagePath(row.page), url: row.page })}
          onSortingChange={(next) => {
            setSorting(next ?? defaultSorting);
            setPage(1);
          }}
          pagination={
            rows.length > PAGE_SIZE
              ? { page, pageSize: PAGE_SIZE, pageSizeOptions: [PAGE_SIZE], rowCount: rows.length }
              : null
          }
          paginationMode="client"
          rows={rows}
          sorting={sorting}
          sortingMode="client"
        />
      ) : null}
    </div>
  );
}
