"use client";

import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import { type DateDisplayContext, formatDisplayDate } from "@/lib/dates/format";
import { cn } from "@/lib/ui/cn";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretRightIcon as CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CaretUpIcon as CaretUp } from "@phosphor-icons/react/dist/csr/CaretUp";
import { CaretUpDownIcon as CaretUpDown } from "@phosphor-icons/react/dist/csr/CaretUpDown";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useMemo, useState } from "react";
import {
  type AggregateSortKey,
  type BacklinksAggregateRow,
  type BacklinksView,
  backlinksSpamTone,
  compareAggregateRows,
  type SortDirection,
  safeExternalUrl,
} from "./backlinks-table-model";

function shortDate(value: string | null, dateDisplay: DateDisplayContext) {
  if (!value) return "";
  try {
    return formatDisplayDate(value, dateDisplay);
  } catch {
    return value;
  }
}

function SortIcon({ active, dir }: Readonly<{ active: boolean; dir: SortDirection }>) {
  if (!active)
    return <CaretUpDown aria-hidden className="shrink-0 opacity-45" size={11} weight="regular" />;
  const Icon = dir === "asc" ? CaretUp : CaretDown;
  return <Icon aria-hidden className="shrink-0 text-accent-text" size={11} weight="regular" />;
}

export function BacklinksAggregateTable({
  fetchedCount,
  rows,
  totalCount,
  view,
}: Readonly<{
  fetchedCount: number;
  rows: BacklinksAggregateRow[];
  totalCount: number;
  view: Exclude<BacklinksView, "backlinks">;
}>) {
  const t = useTranslations("projectBacklinks.workspace.table");
  const tDataTable = useTranslations("shared.controls.dataTable");
  const format = useFormatter();
  const dateDisplay = useDateDisplay();
  const [sort, setSort] = useState<{ dir: SortDirection; key: AggregateSortKey }>({
    dir: "desc",
    key: "linksCount",
  });
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [showAllKeys, setShowAllKeys] = useState<string[]>([]);

  const labels: Record<Exclude<BacklinksView, "backlinks">, string> = {
    anchors: t("anchor"),
    referring_domains: t("referringDomain"),
    top_pages: t("topPage"),
  };

  const sortedRows = useMemo(
    () => [...rows].sort((left, right) => compareAggregateRows(left, right, sort.key, sort.dir)),
    [rows, sort.dir, sort.key],
  );

  function toggleSort(key: AggregateSortKey) {
    setSort((current) =>
      current.key === key
        ? { dir: current.dir === "asc" ? "desc" : "asc", key }
        : { dir: key === "label" ? "asc" : "desc", key },
    );
  }

  function toggleExpand(key: string) {
    setExpandedKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function ariaSort(key: AggregateSortKey) {
    if (sort.key !== key) return "none" as const;
    return sort.dir === "asc" ? ("ascending" as const) : ("descending" as const);
  }

  function nextSortDirection(key: AggregateSortKey): SortDirection {
    if (sort.key === key) return sort.dir === "asc" ? "desc" : "asc";
    return key === "label" ? "asc" : "desc";
  }

  const gridColsClass =
    "grid min-w-[790px] grid-cols-[minmax(220px,1fr)_170px_74px_82px_88px_155px] items-center";

  const columns: {
    align?: "right";
    key: AggregateSortKey;
    label?: string;
    thClassName: string;
  }[] = [
    { key: "label", label: labels[view], thClassName: "" },
    { key: "coverageCount", label: t("coverage"), thClassName: "" },
    { align: "right", key: "domainAuthority", thClassName: "justify-end text-right" },
    { align: "right", key: "spamScore", label: t("spam"), thClassName: "justify-end text-right" },
    { align: "right", key: "linksCount", label: t("links"), thClassName: "justify-end text-right" },
    { key: "firstSeen", label: t("firstSeen"), thClassName: "whitespace-nowrap" },
  ];

  return (
    <>
      <p className="m-0 px-4 py-2 text-[12px] text-fg-muted">
        {t("aggregateWithin", { fetched: fetchedCount, label: labels[view], total: totalCount })}
      </p>
      <div className="overflow-x-auto">
        <section aria-label={labels[view]} className="w-full min-w-[790px]">
          <div
            className={cn(
              gridColsClass,
              tableHeaderBorderClassName,
              "font-sans tabular-nums text-[10px] uppercase tracking-[.08em] text-fg-muted",
            )}
            data-table-header-border="header"
          >
            {columns.map((column) => {
              const columnName =
                column.key === "domainAuthority" ? t("domainAuthority") : (column.label ?? "");
              const sortLabel = tDataTable(
                nextSortDirection(column.key) === "asc" ? "sortAscending" : "sortDescending",
                { column: columnName },
              );
              return (
                <div
                  className={cn("flex items-center px-4 py-2 font-medium", column.thClassName)}
                  data-sort={ariaSort(column.key)}
                  key={column.key}
                >
                  <button
                    aria-label={sortLabel}
                    aria-pressed={sort.key === column.key}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-inherit text-inherit uppercase tracking-inherit hover:text-fg focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-solid",
                      column.align === "right" && "ml-auto justify-end",
                    )}
                    onClick={() => toggleSort(column.key)}
                    type="button"
                  >
                    {column.key === "domainAuthority" ? (
                      <span>{t("domainRatingAbbr")}</span>
                    ) : (
                      <span>{column.label}</span>
                    )}
                    <SortIcon active={sort.key === column.key} dir={sort.dir} />
                  </button>
                </div>
              );
            })}
          </div>
          <div>
            {sortedRows.map((row) => {
              const expanded = expandedKeys.includes(row.key);
              const expandable = row.rows.length > 0;
              const showingAll = showAllKeys.includes(row.key);
              const visibleLinks = showingAll ? row.rows : row.rows.slice(0, 20);
              const hiddenLinkCount = Math.max(0, row.rows.length - visibleLinks.length);
              const spamTone = backlinksSpamTone(row.spamScore);
              const spamColor =
                spamTone === "high"
                  ? "text-red-text"
                  : spamTone === "medium"
                    ? "text-yellow-text"
                    : "";
              const ExpandCaret = expanded ? CaretDown : CaretRight;
              return (
                <Fragment key={row.key}>
                  <div
                    className={cn(
                      gridColsClass,
                      "border-t border-border/70 transition-colors",
                      expandable && "hover:bg-bg-subtle/50",
                    )}
                  >
                    <div className="min-w-0 px-4 py-2.5">
                      {expandable ? (
                        <button
                          aria-expanded={expanded}
                          className="flex w-full min-w-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-[13px] font-medium text-fg hover:text-accent-text focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-solid"
                          onClick={() => toggleExpand(row.key)}
                          type="button"
                        >
                          <ExpandCaret
                            aria-hidden
                            className="shrink-0 text-fg-muted"
                            size={12}
                            weight="regular"
                          />
                          <span className="truncate">{row.label}</span>
                        </button>
                      ) : (
                        <span className="block truncate text-[13px] font-medium">{row.label}</span>
                      )}
                    </div>
                    <div className="px-4 py-2.5 text-[12px] text-fg-muted">
                      {t(row.coverageKind, { count: row.coverageCount })}
                    </div>
                    <div className="px-4 py-2.5 text-right font-sans tabular-nums text-[12.5px]">
                      {format.number(row.domainAuthority)}
                    </div>
                    <div
                      className={`px-4 py-2.5 text-right font-sans tabular-nums text-[12.5px] ${spamColor}`}
                    >
                      {format.number(row.spamScore, {
                        maximumFractionDigits: 1,
                        minimumFractionDigits: 1,
                      })}
                    </div>
                    <div className="px-4 py-2.5 text-right font-sans tabular-nums text-[12.5px]">
                      {expandable ? (
                        <button
                          aria-expanded={expanded}
                          aria-label={`${t("links")}: ${format.number(row.linksCount)}`}
                          className="cursor-pointer border-0 bg-transparent p-0 font-sans tabular-nums text-[12.5px] font-medium text-accent-text hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-solid"
                          onClick={() => toggleExpand(row.key)}
                          type="button"
                        >
                          {format.number(row.linksCount)}
                        </button>
                      ) : (
                        <span className="text-fg-muted">{format.number(row.linksCount)}</span>
                      )}
                    </div>
                    <div className="whitespace-nowrap px-4 py-2.5 text-[12px] text-fg-muted">
                      {shortDate(row.firstSeen, dateDisplay)}
                    </div>
                  </div>
                  {expanded ? (
                    <div className="border-t border-border/50 bg-bg-subtle/40 px-4 py-2.5 pl-9">
                      <ul className="m-0 grid list-none gap-1.5 p-0">
                        {visibleLinks.map((link, index) => {
                          const href = safeExternalUrl(link.sourceUrl);
                          const isNofollow = link.flags.some((flag) => flag === "nofollow");
                          const isSponsored = link.flags.some((flag) => flag === "sponsored");
                          return (
                            <li
                              className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]"
                              key={`${row.key}:${index}:${link.sourceUrl}:${link.targetUrl}`}
                            >
                              {href ? (
                                <a
                                  className="max-w-[380px] truncate font-sans text-[11.5px] text-fg hover:text-accent-text hover:underline"
                                  href={href}
                                  rel="noopener noreferrer nofollow"
                                  target="_blank"
                                  title={href}
                                >
                                  {link.sourceUrl}
                                </a>
                              ) : (
                                <span className="max-w-[380px] truncate font-sans text-[11.5px] text-fg">
                                  {link.sourceUrl || link.sourceDomain}
                                </span>
                              )}
                              <span aria-hidden className="text-fg-muted">
                                →
                              </span>
                              <span
                                className="max-w-[260px] truncate text-fg-muted"
                                title={link.targetUrl}
                              >
                                {link.targetUrl}
                              </span>
                              {[
                                link.anchor,
                                isNofollow ? t("flagNofollow") : null,
                                isSponsored ? t("flagSponsored") : null,
                              ]
                                .filter((badge): badge is string => Boolean(badge))
                                .map((badge) => (
                                  <span
                                    className="rounded bg-bg-elev px-1.5 py-0.5 text-[10.5px] text-fg-muted"
                                    key={badge}
                                  >
                                    {badge}
                                  </span>
                                ))}
                            </li>
                          );
                        })}
                      </ul>
                      {hiddenLinkCount > 0 ? (
                        <button
                          className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-accent-text hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-solid"
                          onClick={() => setShowAllKeys((current) => [...current, row.key])}
                          type="button"
                        >
                          {t("showAll")} ({t("additionalLinks", { count: hiddenLinkCount }).trim()})
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </Fragment>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
