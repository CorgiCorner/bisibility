"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { DataTableColumn, DataTableSort } from "@/components/ui/data-table/data-table-types";
import { PillBadge } from "@/components/ui/Pill";
import { SummaryStrip } from "@/components/ui/SummaryStrip";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import { auditFailureReason } from "@/lib/site-audit/failure";
import { auditCoverage, hasAuditContent } from "@/lib/site-audit/presentation";
import type { SiteAuditIssue, SiteAuditPage, SiteAuditResult } from "@/lib/site-audit/schema";
import { cn } from "@/lib/ui/cn";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SiteAuditPageDetailsDrawer } from "./SiteAuditPageDetailsDrawer";
import { siteAuditTableLayout } from "./site-audit-table-layout";

const numericIssueKeys = {
  http_error: "issues.http_error",
  h1_count: "issues.h1_count",
  missing_image_alt: "issues.missing_image_alt",
  broken_internal_link: "issues.broken_internal_link",
} as const;
const plainIssueKeys = {
  missing_title: "issues.missing_title",
  missing_description: "issues.missing_description",
  noindex: "issues.noindex",
  non_html: "issues.non_html",
  robots_disallowed: "issues.robots_disallowed",
} as const;

type AuditRow = SiteAuditPage & { id: string };

export function SiteAuditResults({
  affectedPagesCount,
  busy = false,
  domain,
  onlyWithIssues: controlledOnlyWithIssues,
  onOnlyWithIssuesChange,
  onUrlQueryChange,
  projectId,
  result,
  showPartial = true,
  showCoverage = true,
  totalPagesCount,
  urlQuery: controlledUrlQuery,
}: Readonly<{
  affectedPagesCount?: number;
  busy?: boolean;
  domain?: string;
  onlyWithIssues?: boolean;
  onOnlyWithIssuesChange?: (value: boolean) => void;
  onUrlQueryChange?: (value: string) => void;
  projectId?: string;
  result: SiteAuditResult;
  showPartial?: boolean;
  showCoverage?: boolean;
  totalPagesCount?: number;
  urlQuery?: string;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [sorting, setSorting] = useState<DataTableSort | null>(null);
  const [selectedPage, setSelectedPage] = useState<SiteAuditPage | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [internalUrlQuery, setInternalUrlQuery] = useState("");
  const [internalOnlyWithIssues, setInternalOnlyWithIssues] = useState(false);
  const urlQuery = controlledUrlQuery ?? internalUrlQuery;
  const setUrlQuery = onUrlQueryChange ?? setInternalUrlQuery;
  const onlyWithIssues = controlledOnlyWithIssues ?? internalOnlyWithIssues;
  const setOnlyWithIssues = onOnlyWithIssuesChange ?? setInternalOnlyWithIssues;
  const coverage = auditCoverage(result);
  const normalizedUrlQuery = urlQuery.trim().toLowerCase();
  const queryScopedPages = normalizedUrlQuery
    ? result.pages.filter(
        (page) =>
          page.url.toLowerCase().includes(normalizedUrlQuery) ||
          page.finalUrl.toLowerCase().includes(normalizedUrlQuery) ||
          (page.title ?? "").toLowerCase().includes(normalizedUrlQuery),
      )
    : result.pages;
  const allPagesCount =
    totalPagesCount ??
    (normalizedUrlQuery
      ? queryScopedPages.length
      : Math.max(result.summary.pages, result.pages.length));
  const pagesWithIssuesCount = queryScopedPages.filter((page) => page.issues.length > 0).length;
  const issueFilterCount = affectedPagesCount ?? pagesWithIssuesCount;
  const visiblePages = onlyWithIssues
    ? queryScopedPages.filter((page) => page.issues.length > 0)
    : queryScopedPages;
  function issueMessage(issue: SiteAuditIssue) {
    if (issue.code === "fetch_failed")
      return t(`fetchReasons.${auditFailureReason(issue.message)}`);
    if (Object.hasOwn(numericIssueKeys, issue.code)) {
      const key = numericIssueKeys[issue.code as keyof typeof numericIssueKeys];
      return t(key, { count: Number(issue.message.match(/\d+/)?.[0] ?? 0) });
    }
    if (Object.hasOwn(plainIssueKeys, issue.code)) {
      const key = plainIssueKeys[issue.code as keyof typeof plainIssueKeys];
      return t(key);
    }
    return issue.message;
  }
  const columns: DataTableColumn<AuditRow>[] = [
    {
      id: "url",
      accessorKey: "url",
      header: t("columns.0"),
      ...siteAuditTableLayout.url,
      cell: ({ row }) => (
        <div className="grid min-w-0 gap-1">
          <span className="truncate font-mono text-[11px]" title={row.original.url}>
            {row.original.url}
          </span>
          <span className="truncate text-fg-muted" title={row.original.title ?? undefined}>
            {hasAuditContent(row.original)
              ? (row.original.title ?? t("noTitle"))
              : t("notAssessed")}
          </span>
          <span className="text-[11px] text-fg-muted">
            {row.original.status === null ? t("notMeasured") : `${row.original.responseTimeMs} ms`}
            {hasAuditContent(row.original) ? ` · ${row.original.h1Count} H1` : ""}
          </span>
        </div>
      ),
    },
    {
      id: "status",
      accessorKey: "status",
      header: t("columns.1"),
      ...siteAuditTableLayout.status,
      cell: ({ row }) => (
        <span className="font-sans tabular-nums">{row.original.status ?? t("notFetched")}</span>
      ),
    },
    {
      id: "indexable",
      accessorKey: "indexable",
      header: t("columns.2"),
      ...siteAuditTableLayout.indexable,
      cell: ({ row }) =>
        hasAuditContent(row.original)
          ? row.original.indexable
            ? t("yes")
            : t("no")
          : t("unknown"),
    },
    {
      id: "links",
      accessorKey: "internalLinkCount",
      header: t("columns.3"),
      ...siteAuditTableLayout.links,
      cell: ({ row }) =>
        !hasAuditContent(row.original) ? (
          t("notAssessed")
        ) : (
          <div className="grid gap-0.5 text-[11px] text-fg-muted">
            <span>{t("internal", { count: row.original.internalLinkCount })}</span>
            <span>{t("external", { count: row.original.externalLinkCount })}</span>
            <span>{t("images", { count: row.original.imageCount })}</span>
          </div>
        ),
    },
    {
      id: "issues",
      accessorFn: (row) => row.issues.length,
      header: t("columns.4"),
      ...siteAuditTableLayout.issues,
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="min-w-0 flex-1">
            {row.original.issues.length ? (
              row.original.issues.slice(0, 2).map((issue) => (
                <p
                  className={`m-0 truncate text-[12px] ${issue.severity === "error" ? "text-red-text" : "text-fg-muted"}`}
                  title={issueMessage(issue)}
                  key={issue.code}
                >
                  {issueMessage(issue)}
                </p>
              ))
            ) : (
              <PillBadge>{t("passed")}</PillBadge>
            )}
          </div>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setSelectedPage(row.original);
              setDetailsOpen(true);
            }}
          >
            {t("details")}
          </Button>
        </div>
      ),
    },
  ];
  return (
    <div className="grid min-w-0 gap-4">
      {showCoverage ? (
        <SummaryStrip
          className="border border-border"
          sentence={t(coverage.unavailable ? "unavailableSummary" : "summary", {
            ...result.summary,
            ...coverage,
          })}
          tone={result.summary.errors ? "dropped" : "steady"}
        />
      ) : null}
      {showPartial && result.state === "partial" ? (
        <p className="m-0 text-[13px] text-fg-muted" role="status">
          {result.stopReason === "finished"
            ? t("partialUnavailable")
            : t("partial", { reason: t(`stopReasons.${result.stopReason}`) })}
        </p>
      ) : null}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="text-[14px] font-semibold">{t("urlIssues")}</div>
          <div className="flex flex-wrap items-center gap-2">
            <fieldset
              className="m-0 flex flex-wrap gap-1.5 border-0 p-0"
              aria-label={t("urlIssues")}
            >
              <button
                aria-pressed={!onlyWithIssues}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors",
                  !onlyWithIssues
                    ? "border-border-control bg-bg-subtle text-fg"
                    : "border-border bg-transparent text-fg-muted hover:text-fg",
                )}
                onClick={() => setOnlyWithIssues(false)}
                type="button"
              >
                {t("findings.allPages", { count: allPagesCount })}
              </button>
              <button
                aria-pressed={onlyWithIssues}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors",
                  onlyWithIssues
                    ? "border-border-control bg-bg-subtle text-fg"
                    : "border-border bg-transparent text-fg-muted hover:text-fg",
                )}
                onClick={() => setOnlyWithIssues(true)}
                type="button"
              >
                {t("findings.onlyWithIssues", { count: issueFilterCount })}
              </button>
            </fieldset>
            <ToolbarSearch
              className="w-full sm:w-56"
              id="site-audit-pages-search"
              label={t("findings.urlSearchPlaceholder")}
              onChange={setUrlQuery}
              placeholder={t("findings.urlSearchPlaceholder")}
              value={urlQuery}
              variant="outlined"
            />
          </div>
        </div>
        <DataTable<AuditRow>
          ariaLabel={t("urlIssues")}
          bordered={false}
          className="[&_[role=row]>:first-child]:pl-4 [&_[role=row]>:last-child]:pr-4"
          columns={columns}
          density="comfortable"
          id="site-audit-results"
          layout="auto"
          onSortingChange={setSorting}
          pending={busy}
          rows={visiblePages.map((page) => ({ ...page, id: page.url }))}
          sorting={sorting}
          sortingMode="client"
        />
      </Card>
      <SiteAuditPageDetailsDrawer
        domain={domain}
        issueMessage={issueMessage}
        onClose={() => setDetailsOpen(false)}
        onExited={() => setSelectedPage(null)}
        open={detailsOpen}
        projectId={projectId}
        selectedPage={selectedPage}
      />
      <p className="m-0 text-[11px] leading-relaxed text-fg-muted">{t("limitations")}</p>
    </div>
  );
}
