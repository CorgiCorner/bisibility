"use client";

import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import { isPlatformDomain } from "@/lib/competitors/suggestion-evidence";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon as CaretUp } from "@phosphor-icons/react/dist/csr/CaretUp";
import { CaretUpDownIcon as CaretUpDown } from "@phosphor-icons/react/dist/csr/CaretUpDown";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

export type DiscoverySortKey =
  | "avgPosition"
  | "domain"
  | "estimatedTraffic"
  | "intersections"
  | "organicKeywords";

export function normalizeDiscoveryHost(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

export function compareDiscoveryRows(
  a: OrganicCompetitorRow,
  b: OrganicCompetitorRow,
  key: DiscoverySortKey,
  dir: "asc" | "desc",
) {
  const sign = dir === "asc" ? 1 : -1;
  if (key === "domain") return a.domain.localeCompare(b.domain) * sign;
  const av = a[key] ?? -1;
  const bv = b[key] ?? -1;
  return av !== bv ? (av - bv) * sign : a.domain.localeCompare(b.domain);
}

export function intersectSelectedDiscoveryDomains(
  selected: ReadonlySet<string>,
  rows: readonly OrganicCompetitorRow[],
) {
  if (selected.size === 0) return selected as Set<string>;
  const hosts = new Set(rows.map((row) => normalizeDiscoveryHost(row.domain)));
  const retained = new Set(
    [...selected].filter((domain) => hosts.has(normalizeDiscoveryHost(domain))),
  );
  return retained.size === selected.size ? (selected as Set<string>) : retained;
}

export function toggleDiscoverySelectionSet(
  current: ReadonlySet<string>,
  domain: string,
  checked: boolean,
) {
  const next = new Set(current);
  if (checked) next.add(domain);
  else next.delete(domain);
  return next;
}

export function untrackedSelectedDiscoveryCandidates(
  selected: ReadonlySet<string>,
  rows: readonly OrganicCompetitorRow[] | null,
  trackedSet: ReadonlySet<string>,
) {
  const activeHosts = new Set((rows ?? []).map((row) => normalizeDiscoveryHost(row.domain)));
  return [...selected].filter((domain) => {
    const host = normalizeDiscoveryHost(domain);
    return activeHosts.has(host) && !trackedSet.has(host);
  });
}

export function filterAndSortDiscoveryRows(
  rows: readonly OrganicCompetitorRow[] | null,
  options: {
    hidePlatforms: boolean;
    hideTracked: boolean;
    search: string;
    sortDir: "asc" | "desc";
    sortKey: DiscoverySortKey;
    trackedSet: ReadonlySet<string>;
  },
) {
  if (!rows) return [];
  const needle = options.search.trim().toLowerCase();
  return rows
    .filter((row) => {
      if (needle && !row.domain.toLowerCase().includes(needle)) return false;
      if (options.hideTracked && options.trackedSet.has(normalizeDiscoveryHost(row.domain))) {
        return false;
      }
      if (options.hidePlatforms && isPlatformDomain(row.domain)) return false;
      return true;
    })
    .sort((a, b) => compareDiscoveryRows(a, b, options.sortKey, options.sortDir));
}

export function OrganicCompetitorDiscoveryTable({
  addingDomain,
  canAdd,
  onAdd,
  onToggleSelect,
  onToggleSort,
  projectRef,
  rows,
  selectedDomains,
  sortDir,
  sortKey,
  trackedSet,
}: Readonly<{
  addingDomain: string | null;
  canAdd: boolean;
  onAdd: (domain: string) => void;
  onToggleSelect?: (domain: string, checked: boolean) => void;
  onToggleSort: (key: DiscoverySortKey) => void;
  projectRef?: ProjectRef;
  rows: readonly OrganicCompetitorRow[];
  selectedDomains?: ReadonlySet<string>;
  sortDir: "asc" | "desc";
  sortKey: DiscoverySortKey;
  trackedSet: ReadonlySet<string>;
}>) {
  const t = useTranslations("projectCompetitors.discovery");
  const uiT = useTranslations("projectCompetitors.ui");
  const format = useFormatter();
  const maxIntersections = Math.max(1, ...rows.map((row) => row.intersections));
  const selectable = canAdd && Boolean(onToggleSelect);

  const columns: { align: "left" | "right"; key: DiscoverySortKey; label: string }[] = [
    { align: "left", key: "domain", label: t("columns.domain") },
    { align: "right", key: "intersections", label: t("columns.overlap") },
    { align: "right", key: "estimatedTraffic", label: t("columns.traffic") },
    { align: "right", key: "organicKeywords", label: t("columns.keywords") },
    { align: "right", key: "avgPosition", label: t("columns.avgPosition") },
  ];

  return (
    <div className="overflow-x-auto rounded-control border border-border">
      <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
        <thead>
          <tr className={tableHeaderBorderClassName}>
            {selectable ? <th className="w-10 px-3 py-2" /> : null}
            {columns.map((col) => (
              <th
                className={cn(
                  "px-3.5 py-2 text-[11.5px] font-semibold text-fg-muted",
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
                  {col.label}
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
            <th className="px-3.5 py-2 text-right text-[11.5px] font-semibold text-fg-muted">
              {t("columns.action")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isTracked = trackedSet.has(normalizeDiscoveryHost(row.domain));
            const isSelected = Boolean(selectedDomains?.has(row.domain));
            const barPct = Math.max(6, Math.round((row.intersections / maxIntersections) * 100));
            const overviewHref = projectRef
              ? `${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(row.domain)}`
              : null;
            const backlinksHref = projectRef
              ? `${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(row.domain)}&scope=site`
              : null;

            return (
              <tr
                className={cn(
                  "border-b border-border/70 last:border-b-0",
                  isSelected && "bg-bg-subtle",
                )}
                key={row.domain}
              >
                {selectable ? (
                  <td className="px-3 py-2">
                    <Checkbox
                      aria-label={row.domain}
                      checked={isSelected}
                      disabled={isTracked}
                      onChange={(event) =>
                        onToggleSelect?.(row.domain, event.currentTarget.checked)
                      }
                    />
                  </td>
                ) : null}
                <td className="px-3.5 py-2 font-medium text-fg">
                  <div className="inline-flex items-center gap-1.5">
                    {overviewHref ? (
                      <Link
                        className="inline-flex items-center gap-1 text-fg hover:text-accent-text hover:underline"
                        href={overviewHref}
                        title={uiT("inspectDomainOverview", { domain: row.domain })}
                      >
                        <span>{row.domain}</span>
                        <ArrowUpRight
                          aria-hidden
                          className="shrink-0 opacity-70"
                          size={11}
                          weight="regular"
                        />
                      </Link>
                    ) : (
                      row.domain
                    )}
                    {backlinksHref ? (
                      <Link
                        aria-label={`${t("columns.backlinks")}: ${row.domain}`}
                        className="text-fg-muted hover:text-accent-text"
                        href={backlinksHref}
                        title={t("columns.backlinks")}
                      >
                        <LinkIcon aria-hidden size={12} weight="regular" />
                      </Link>
                    ) : null}
                  </div>
                </td>
                <td className="px-3.5 py-2 text-right font-sans tabular-nums">
                  <div className="inline-flex items-center gap-2">
                    <span className="inline-block h-1.5 w-16 overflow-hidden rounded-full bg-bg-sunken">
                      <span
                        className="block h-full rounded-full bg-accent-solid"
                        style={{ width: `${barPct}%` }}
                      />
                    </span>
                    {overviewHref ? (
                      <Link
                        className="text-fg hover:text-accent-text hover:underline"
                        href={overviewHref}
                        title={uiT("inspectDomainOverview", { domain: row.domain })}
                      >
                        {format.number(row.intersections)}
                      </Link>
                    ) : (
                      <span>{format.number(row.intersections)}</span>
                    )}
                  </div>
                </td>
                <td className="px-3.5 py-2 text-right font-sans tabular-nums text-fg">
                  {row.estimatedTraffic !== null
                    ? format.number(Math.round(row.estimatedTraffic))
                    : uiT("notAvailable")}
                </td>
                <td className="px-3.5 py-2 text-right font-sans tabular-nums text-fg-muted">
                  {row.organicKeywords !== null
                    ? format.number(row.organicKeywords)
                    : uiT("notAvailable")}
                </td>
                <td className="px-3.5 py-2 text-right font-sans tabular-nums text-fg-muted">
                  {row.avgPosition !== null ? row.avgPosition.toFixed(1) : uiT("notAvailable")}
                </td>
                <td className="px-3.5 py-2 text-right">
                  {isTracked ? (
                    <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                      {t("trackedBadge")}
                    </span>
                  ) : canAdd ? (
                    <Button
                      disabled={Boolean(addingDomain)}
                      loading={addingDomain === row.domain}
                      onClick={() => onAdd(row.domain)}
                      size="xs"
                      type="button"
                      variant="outline"
                    >
                      {t("addButton")}
                    </Button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
