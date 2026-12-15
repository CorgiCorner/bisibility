"use client";

import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import { clientProjectPagePath } from "@/lib/pages/client-page-path";
import { appPath } from "@/lib/routing/app-path";
import {
  inlineAuditIssuePages,
  type SiteAuditIssuePage,
  type SiteAuditRule,
} from "@/lib/site-audit/issue-overview";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SiteAuditIssueEvidence } from "./SiteAuditIssueEvidence";
import type { SiteAuditIssueActions } from "./SiteAuditIssues";

export function siteAuditOpenInPagesHref(
  projectId: string | undefined,
  domain: string | undefined,
  url: string,
) {
  if (!projectId?.startsWith("prj_") || !domain) return null;
  const path = clientProjectPagePath(domain, url);
  return path ? `${appPath(projectId, "pages")}?q=${encodeURIComponent(path)}` : null;
}

export function SiteAuditAffectedPages({
  actions,
  domain,
  projectId,
  report,
  rule,
}: Readonly<{
  actions?: SiteAuditIssueActions;
  domain?: string;
  projectId: string;
  report: SavedSiteAudit;
  rule: SiteAuditRule;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [cursor, setCursor] = useState<number[]>([0]);
  const [selected, setSelected] = useState<SiteAuditIssuePage | null>(null);
  const [urlQuery, setUrlQuery] = useState("");
  const [debouncedUrlQuery, setDebouncedUrlQuery] = useState("");
  const searchId = `site-audit-affected-search-${rule}`;
  const after = cursor.at(-1) ?? 0;

  useEffect(() => {
    const trimmed = urlQuery.trim();
    const timer = setTimeout(() => {
      setDebouncedUrlQuery((current) => {
        if (current !== trimmed) setCursor([0]);
        return trimmed;
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [urlQuery]);

  const affected = useQuery({
    queryKey: [
      "site-audit-affected",
      projectId,
      report.id,
      report.result.completedAt,
      rule,
      after,
      debouncedUrlQuery,
    ],
    queryFn: () =>
      actions?.pages({
        projectId,
        reportId: report.id,
        expectedAt: report.result.completedAt,
        issue: rule,
        after,
        ...(debouncedUrlQuery ? { urlQuery: debouncedUrlQuery } : {}),
      }) ?? null,
    enabled: Boolean(actions),
    staleTime: Infinity,
  });
  const pages = actions
    ? affected.data?.pages
    : inlineAuditIssuePages(report.result.pages, rule, after, urlQuery).pages;
  const next = affected.data?.next;

  if (selected) {
    const pagesHref = siteAuditOpenInPagesHref(
      projectId,
      domain,
      selected.page.finalUrl || selected.page.url,
    );
    return (
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button size="xs" variant="outline" onClick={() => setSelected(null)}>
            {t("findings.backToPages")}
          </Button>
          {pagesHref ? (
            <Link
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium text-fg-muted hover:bg-bg-subtle hover:text-accent-text"
              href={pagesHref}
            >
              {t("findings.openInPages")}
              <ArrowUpRight aria-hidden size={12} weight="regular" />
            </Link>
          ) : null}
        </div>
        <SiteAuditIssueEvidence
          finding={selected}
          rule={rule}
          recheck={
            actions?.recheck
              ? {
                  actions: actions.recheck,
                  request: {
                    projectId,
                    reportId: report.id,
                    expectedAt: report.result.completedAt,
                    issue: rule,
                    pageUrl: selected.page.url,
                  },
                }
              : undefined
          }
        />
      </div>
    );
  }
  if (actions && affected.isPending) {
    return (
      <div role="status" className="flex items-center gap-2 text-ui-caption text-fg-muted">
        <Spinner />
        {t("findings.loading")}
      </div>
    );
  }
  if (affected.isError || !pages) {
    return (
      <p className="m-0 text-ui-body text-red-text" role="alert">
        {t("errorLoad")}
      </p>
    );
  }
  if (!pages.length && !urlQuery.trim()) {
    return <p className="m-0 text-ui-body text-fg-muted">{t("findings.noEvidence")}</p>;
  }

  const normalizedQuery = urlQuery.trim().toLowerCase();
  const visiblePages = normalizedQuery
    ? pages.filter(
        (finding) =>
          finding.page.url.toLowerCase().includes(normalizedQuery) ||
          finding.page.finalUrl.toLowerCase().includes(normalizedQuery),
      )
    : pages;

  return (
    <div className="grid min-w-0 gap-3">
      <ToolbarSearch
        className="w-full"
        id={searchId}
        label={t("findings.urlSearchPlaceholder")}
        onChange={setUrlQuery}
        placeholder={t("findings.urlSearchPlaceholder")}
        value={urlQuery}
        variant="outlined"
      />
      {visiblePages.length ? (
        <ul className="m-0 grid list-none divide-y divide-border p-0">
          {visiblePages.map((finding) => {
            const pagesHref = siteAuditOpenInPagesHref(
              projectId,
              domain,
              finding.page.finalUrl || finding.page.url,
            );
            return (
              <li
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
                key={finding.page.url}
              >
                <span className="min-w-0 flex-1 break-all font-mono text-ui-caption">
                  {finding.page.url}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {pagesHref ? (
                    <Link
                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-fg-muted hover:bg-bg-subtle hover:text-accent-text"
                      href={pagesHref}
                    >
                      {t("findings.openInPages")}
                      <ArrowUpRight aria-hidden size={10} weight="regular" />
                    </Link>
                  ) : null}
                  <Button size="xs" variant="outline" onClick={() => setSelected(finding)}>
                    {t("details")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-ui-body text-fg-muted">{t("findings.noMatchingUrls")}</p>
      )}
      {cursor.length > 1 || next != null ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="xs"
            variant="outline"
            disabled={cursor.length === 1}
            onClick={() => setCursor(cursor.slice(0, -1))}
          >
            {t("previousPages")}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={next == null}
            onClick={() => next != null && setCursor([...cursor, next])}
          >
            {t("nextPages")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
