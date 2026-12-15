"use client";

import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import { formatDisplayDate } from "@/lib/dates/format";
import type { ReferringDomainRow } from "@/lib/providers/types";
import { cn } from "@/lib/ui/cn";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon as CaretUp } from "@phosphor-icons/react/dist/csr/CaretUp";
import { CaretUpDownIcon as CaretUpDown } from "@phosphor-icons/react/dist/csr/CaretUpDown";
import { useFormatter, useTranslations } from "next-intl";
import {
  REFERRING_DOMAINS_COLUMNS,
  type ReferringDomainSortKey,
} from "./backlinks-referring-domains-model";
import { backlinksSpamTone } from "./backlinks-table-model";

type ReferringDomainsTableProps = {
  onToggleSort: (key: ReferringDomainSortKey) => void;
  rows: readonly ReferringDomainRow[];
  sortDir: "asc" | "desc";
  sortKey: ReferringDomainSortKey;
};

export function ReferringDomainsTable({
  onToggleSort,
  rows,
  sortDir,
  sortKey,
}: Readonly<ReferringDomainsTableProps>) {
  const t = useTranslations("projectBacklinks.workspace.referringDomainsPanel");
  const format = useFormatter();
  const dateDisplay = useDateDisplay();

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className={tableHeaderBorderClassName}>
            {REFERRING_DOMAINS_COLUMNS.map((col) => (
              <th
                className={cn(
                  "px-4 py-2 text-[11.5px] font-semibold text-fg-muted",
                  col.align === "right" ? "text-right" : "text-left",
                )}
                key={col.key}
              >
                <button
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-semibold text-fg-muted hover:text-fg",
                    col.align === "right" ? "flex-row-reverse" : "",
                  )}
                  onClick={() => onToggleSort(col.key)}
                  type="button"
                >
                  {t(`columns.${col.labelKey}`)}
                  {sortKey !== col.key ? (
                    <CaretUpDown aria-hidden className="opacity-45" size={11} weight="regular" />
                  ) : sortDir === "asc" ? (
                    <CaretUp aria-hidden className="text-accent-text" size={11} weight="regular" />
                  ) : (
                    <CaretDown
                      aria-hidden
                      className="text-accent-text"
                      size={11}
                      weight="regular"
                    />
                  )}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              className="border-b border-border/70 last:border-b-0 hover:bg-bg-subtle/40"
              key={row.domain}
            >
              <td className="px-4 py-2 font-medium text-fg">{row.domain}</td>
              <td className="px-4 py-2 text-right font-mono tabular-nums text-fg">{row.rank}</td>
              <td className="px-4 py-2 text-right font-mono tabular-nums text-fg">
                {format.number(row.backlinks)}
              </td>
              <td className="px-4 py-2 text-right font-mono tabular-nums text-fg-muted">
                {format.number(row.dofollowBacklinks)}
              </td>
              <td className="px-4 py-2 text-right font-mono tabular-nums text-fg-muted">
                {format.number(row.referringPages)}
              </td>
              <td className="px-4 py-2 text-right font-mono tabular-nums">
                <span className={cn("font-semibold", backlinksSpamTone(row.spamScore))}>
                  {row.spamScore}
                </span>
              </td>
              <td className="px-4 py-2 text-right text-[12px] text-fg-muted">
                {row.firstSeen ? formatDisplayDate(row.firstSeen, dateDisplay) : "-"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
