"use client";

import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import type { useFormatter, useTranslations } from "next-intl";
import type { ProjectPagesTableRow } from "./project-pages-columns";
import { PageColumnHeading, PageMissingValue } from "./project-pages-conversions-column";

const metrics = [
  ["aiClicks", "clicks"],
  ["aiImpressions", "impressions"],
  ["aiCtr", "ctr"],
] as const;

export function projectPagesAiColumns({
  disconnected,
  format,
  t,
}: {
  disconnected: boolean;
  format: ReturnType<typeof useFormatter>;
  t: ReturnType<typeof useTranslations<"projectPages">>;
}): DataTableColumn<ProjectPagesTableRow>[] {
  const hint = t("aiSearch.source");
  return metrics.map(([id, field]) => {
    const label = t(`aiSearch.${id}`);
    return {
      cell: ({ row }) => {
        const value = row.original.aiSearch?.[field];
        if (value == null) return <PageMissingValue source={hint} />;
        return format.number(
          value,
          field === "ctr" ? { maximumFractionDigits: 2, style: "percent" } : undefined,
        );
      },
      header: () => (
        <PageColumnHeading
          disconnected={disconnected}
          hint={hint}
          kind="search_console"
          label={label}
        />
      ),
      id,
      meta: { align: "end", sortField: id, sortable: true, title: label },
      minSize: 88,
      size: id === "aiImpressions" ? 144 : 108,
    };
  });
}
