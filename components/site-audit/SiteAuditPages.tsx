"use client";

import { Button } from "@/components/ui/Button";
import type { SavedSiteAudit, SiteAuditPage } from "@/lib/site-audit/schema";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SiteAuditResultsLoading } from "./SiteAuditLoading";
import { SiteAuditResults } from "./SiteAuditResults";

export type SiteAuditPagesAction = (input: {
  projectId: string;
  reportId: string;
  after: number;
}) => Promise<{ pages: SiteAuditPage[]; next: number | null } | null>;

export function SiteAuditPages({
  active,
  loadPages,
  projectId,
  report,
}: Readonly<{
  active: boolean;
  loadPages?: SiteAuditPagesAction;
  projectId: string;
  report: SavedSiteAudit;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [cursors, setCursors] = useState([0]);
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
    ],
    queryFn: () => loadPages?.({ projectId, reportId: report.id, after }) ?? null,
    enabled: readPages,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  if (readPages && query.isPending)
    return <SiteAuditResultsLoading label={t("findings.loading")} />;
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
    <div className="grid gap-3" aria-busy={readPages && query.isFetching}>
      <SiteAuditResults
        result={result}
        showPartial={!active && !report.run}
        showCoverage={!report.run}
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
