import {
  formatRowCount,
  formatRowCtr,
} from "@/components/search-insights/search-insights-rows-model";
import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import { pageHref, type SearchInsightsPageRow } from "@/lib/search-insights/queries/top-rows-model";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import type { useTranslations } from "next-intl";
import { searchInsightsMetricColumn } from "./search-insights-metric-column";
import { SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS } from "./search-insights-table-columns";

export type SearchInsightsPageDataTableRow = SearchInsightsPageRow & { id: string };

type SearchInsightsPageColumnsOptions = {
  keyEventsConfigured: boolean | null;
  locale: string;
  showTraffic: boolean;
  sortable: boolean;
  t: ReturnType<typeof useTranslations<"projectSearchInsights.copy">>;
};

const NUMBER = "font-sans tabular-nums text-ui-caption";

function PageLink({
  t,
  url,
}: Readonly<{
  t: ReturnType<typeof useTranslations<"projectSearchInsights.copy">>;
  url: string;
}>) {
  const href = pageHref(url);
  if (!href) return null;
  return (
    <a
      className="inline-grid size-6 place-items-center rounded-control border border-border-control opacity-50 transition-opacity hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
      title={t("openUrl", { url: href })}
    >
      <ArrowUpRight aria-hidden size={12} weight="regular" />
    </a>
  );
}

export function searchInsightsPageColumns({
  keyEventsConfigured,
  locale,
  showTraffic,
  sortable,
  t,
}: SearchInsightsPageColumnsOptions): readonly DataTableColumn<SearchInsightsPageDataTableRow>[] {
  const columns: DataTableColumn<SearchInsightsPageDataTableRow>[] = [
    {
      accessorKey: "path",
      cell: ({ row }) => (
        <span
          className="block truncate font-sans tabular-nums text-ui-caption"
          title={row.original.url}
        >
          {row.original.path}
        </span>
      ),
      header: t("page"),
      id: "text",
      meta: {
        flex: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.text.flex,
        sortField: "text",
        sortable,
        title: t("page"),
      },
      minSize: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.text.minSize,
      size: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.text.size,
    },
    searchInsightsMetricColumn("clicks", locale, sortable, t),
  ];
  if (showTraffic) {
    columns.push(
      {
        accessorKey: "sessions",
        cell: ({ row }) => (
          <span
            className={`${NUMBER} text-fg-muted`}
            title={row.original.sessions === null ? t("noSessionsMatch") : undefined}
          >
            {row.original.sessions === null ? "-" : formatRowCount(row.original.sessions, locale)}
          </span>
        ),
        enableSorting: false,
        header: t("organicSessions"),
        id: "sessions",
        meta: { align: "end", title: t("sessionsJoinTip") },
        minSize: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.sessions.minSize,
        size: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.sessions.size,
      },
      {
        accessorKey: "engagementRate",
        cell: ({ row }) => (
          <span
            className={`${NUMBER} text-fg-muted`}
            title={row.original.engagementRate === null ? t("engagementRateTip") : undefined}
          >
            {row.original.engagementRate === null
              ? "-"
              : formatRowCtr(row.original.engagementRate, locale)}
          </span>
        ),
        enableSorting: false,
        header: t("engagement"),
        id: "engagement",
        meta: { align: "end", title: t("engagementRateTip") },
        minSize: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.engagement.minSize,
        size: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.engagement.size,
      },
    );
    if (keyEventsConfigured === true) {
      columns.push({
        accessorKey: "keyEvents",
        cell: ({ row }) => (
          <span
            className={`${NUMBER} text-fg-muted`}
            title={row.original.keyEvents === null ? t("keyEventsTip") : undefined}
          >
            {row.original.keyEvents === null ? "-" : formatRowCount(row.original.keyEvents, locale)}
          </span>
        ),
        enableSorting: false,
        header: t("keyEvents"),
        id: "key-events",
        meta: { align: "end", title: t("keyEventsTip") },
        minSize: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.keyEvents.minSize,
        size: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.keyEvents.size,
      });
    } else {
      columns.push(searchInsightsMetricColumn("position", locale, sortable, t));
    }
  } else {
    columns.push(
      searchInsightsMetricColumn("impressions", locale, sortable, t),
      searchInsightsMetricColumn("ctr", locale, sortable, t),
      searchInsightsMetricColumn("position", locale, sortable, t),
    );
  }
  columns.push({
    cell: ({ row }) => <PageLink t={t} url={row.original.url} />,
    enableSorting: false,
    header: () => <span className="sr-only">{t("actions")}</span>,
    id: "actions",
    meta: { align: "end", lockResize: true, title: t("actions") },
    minSize: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.actions.minSize,
    size: SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS.actions.size,
  });
  return columns;
}
