"use client";

import { Button } from "@/components/ui/Button";
import type { SavedSiteAudit, SiteAuditPage } from "@/lib/site-audit/schema";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SiteAuditResultsLoading } from "./SiteAuditLoading";
import { SiteAuditResults } from "./SiteAuditResults";

export type SiteAuditPagesAction = (input: {
  projectId: string;
  reportId: string;
  after: number;
  onlyWithIssues?: boolean;
  urlQuery?: string;
}) => Promise<{
  affectedPagesCount?: number;
  matchingPagesCount?: number;
  pages: SiteAuditPage[];
  next: number | null;
} | null>;

export function SiteAuditPages({
  active,
  domain,
  loadPages,
  projectId,
  report,
}: Readonly<{
  active: boolean;
  domain?: string;
  loadPages?: SiteAuditPagesAction;
  projectId: string;
  report: SavedSiteAudit;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [cursors, setCursors] = useState([0]);
  const [urlQuery, setUrlQuery] = useState("");
  const [debouncedUrlQuery, setDebouncedUrlQuery] = useState("");
  const [onlyWithIssues, setOnlyWithIssues] = useState(false);

  useEffect(() => {
    const trimmed = urlQuery.trim();
    const timer = setTimeout(() => {
      setDebouncedUrlQuery((current) => {
        if (current !== trimmed) setCursors([0]);
        return trimmed;
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [urlQuery]);

  const after = cursors.at(-1) ?? 0;
  const readPages = Boolean(report.run && loadPages);
  const query = useQuery({
    queryKey: [
      "site-audit-pages",
      projectId,
      report.id,
      report.run?.completedAt,
      report.run?.pagesCrawled,
      after,
      onlyWithIssues,
      debouncedUrlQuery,
    ],
    queryFn: () =>
      loadPages?.({
        projectId,
        reportId: report.id,
        after,
        ...(onlyWithIssues ? { onlyWithIssues: true } : {}),
        ...(debouncedUrlQuery ? { urlQuery: debouncedUrlQuery } : {}),
      }) ?? null,
    enabled: readPages,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  if (readPages && query.isPending)
    return <SiteAuditResultsLoading label={t("findings.loading")} variant="pages" />;
  if (readPages && (query.isError || !query.data)) {
    return (
      <p role="alert" className="m-0 text-ui-body text-red-text">
        {t("errorLoad")}
      </p>
    );
  }
  const result = query.data ? { ...report.result, pages: query.data.pages } : report.result;
  const next = query.data?.next;
  return (
    <div className="grid gap-3">
      <SiteAuditResults
        affectedPagesCount={query.data?.affectedPagesCount}
        busy={readPages && query.isFetching}
        domain={domain}
        onlyWithIssues={onlyWithIssues}
        onOnlyWithIssuesChange={(nextOnlyWithIssues) => {
          setOnlyWithIssues(nextOnlyWithIssues);
          setCursors([0]);
        }}
        onUrlQueryChange={setUrlQuery}
        projectId={projectId}
        result={result}
        showCoverage={!report.run}
        showPartial={!active && !report.run}
        totalPagesCount={
          readPages
            ? (query.data?.matchingPagesCount ??
              (debouncedUrlQuery
                ? undefined
                : Math.max(
                    report.run?.pagesCrawled ?? 0,
                    report.result.summary.pages,
                    report.result.pages.length,
                  )))
            : undefined
        }
        urlQuery={urlQuery}
      />
      {cursors.length > 1 || next != null ? (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={cursors.length === 1 || query.isFetching}
            size="xs"
            variant="outline"
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            {t("previousPages")}
          </Button>
          <Button
            disabled={next == null || query.isFetching}
            size="xs"
            variant="outline"
            onClick={() => next != null && setCursors([...cursors, next])}
          >
            {t("nextPages")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
