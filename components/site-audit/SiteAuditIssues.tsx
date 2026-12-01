"use client";

import { AppDrawer } from "@/components/ui/AppDrawer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import {
  auditIssueOverviewFromPages,
  inlineAuditIssuePages,
  type SiteAuditIssueOverview,
  type SiteAuditIssuePage,
  type SiteAuditRule,
} from "@/lib/site-audit/issue-overview";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SiteAuditIssueEvidence, type SiteAuditRecheckActions } from "./SiteAuditIssueEvidence";

export type SiteAuditIssueActions = {
  recheck?: SiteAuditRecheckActions;
  overview: (input: {
    projectId: string;
    reportId: string;
    expectedAt: string;
  }) => Promise<SiteAuditIssueOverview | null>;
  pages: (input: {
    projectId: string;
    reportId: string;
    expectedAt: string;
    issue: SiteAuditRule;
    after: number;
  }) => Promise<{ pages: SiteAuditIssuePage[]; next: number | null } | null>;
};

export function SiteAuditIssues({
  actions,
  projectId,
  report,
  active,
}: Readonly<{
  actions?: SiteAuditIssueActions;
  projectId: string;
  report: SavedSiteAudit;
  active: boolean;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [rule, setRule] = useState<SiteAuditRule | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const revision = report.result.completedAt;
  const scope = { projectId, reportId: report.id, expectedAt: revision };
  const overview = useQuery({
    queryKey: ["site-audit-issues", projectId, report.id, revision],
    queryFn: () => actions?.overview(scope) ?? null,
    enabled: Boolean(actions) && !active,
    staleTime: Infinity,
  });
  const result = actions ? overview.data : auditIssueOverviewFromPages(report.result.pages);
  if (active)
    return (
      <Card>
        <p role="status" className="m-0 text-ui-body text-fg-muted">
          {t("findings.pending")}
        </p>
      </Card>
    );
  if (actions && overview.isPending) return <Loading />;
  if (overview.isError || !result)
    return (
      <p role="alert" className="m-0 text-ui-body text-red-text">
        {t("errorLoad")}
      </p>
    );
  return (
    <>
      <Card className="grid gap-2">
        <p className="m-0 text-ui-caption text-fg-muted">
          {t("findings.coverage", {
            fetched: result.fetched,
            blocked: result.blocked,
            unavailable: result.unavailable,
          })}
        </p>
        {report.result.state === "partial" &&
        (!report.run || report.run.stopReason === "finished") ? (
          <p className="m-0 text-ui-caption text-fg-muted">
            {report.result.stopReason === "finished"
              ? t("partialUnavailable")
              : t("partial", { reason: t(`stopReasons.${report.result.stopReason}`) })}
          </p>
        ) : null}
        {result.groups.length ? (
          <ul className="m-0 grid list-none divide-y divide-border p-0">
            {result.groups.map(({ rule, count }) => (
              <li
                className="grid justify-items-start gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                key={rule}
              >
                <span className="min-w-0 break-words text-ui-body font-medium">
                  {t(`findings.rules.${rule}`)}
                </span>
                {report.result.detailsExpiredAt ? (
                  <span className="text-ui-caption text-fg-muted">
                    {t("findings.affected", { count })}
                  </span>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setRule(rule);
                      setIssueOpen(true);
                    }}
                  >
                    {t("findings.affected", { count })}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-ui-body">
            {t(result.fetched ? "findings.none" : "findings.noCoverage")}
          </p>
        )}
      </Card>
      <AppDrawer
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        onExited={() => setRule(null)}
        title={rule ? t(`findings.rules.${rule}`) : t("findings.issues")}
        sheetOnMobile
      >
        {rule ? (
          <AffectedPages
            actions={actions}
            projectId={projectId}
            report={report}
            rule={rule}
            key={`${report.id}:${revision}:${rule}`}
          />
        ) : null}
      </AppDrawer>
    </>
  );
}

function AffectedPages({
  actions,
  projectId,
  report,
  rule,
}: Readonly<{
  actions?: SiteAuditIssueActions;
  projectId: string;
  report: SavedSiteAudit;
  rule: SiteAuditRule;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [cursor, setCursor] = useState<number[]>([0]);
  const [selected, setSelected] = useState<SiteAuditIssuePage | null>(null);
  const after = cursor.at(-1) ?? 0;
  const affected = useQuery({
    queryKey: ["site-audit-affected", projectId, report.id, report.result.completedAt, rule, after],
    queryFn: () =>
      actions?.pages({
        projectId,
        reportId: report.id,
        expectedAt: report.result.completedAt,
        issue: rule,
        after,
      }) ?? null,
    enabled: Boolean(actions),
    staleTime: Infinity,
  });
  const pages = actions
    ? affected.data?.pages
    : inlineAuditIssuePages(report.result.pages, rule, after).pages;
  const next = affected.data?.next;
  if (selected)
    return (
      <div className="grid gap-4">
        <div>
          <Button size="xs" variant="outline" onClick={() => setSelected(null)}>
            {t("findings.backToPages")}
          </Button>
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
  if (actions && affected.isPending) return <Loading />;
  if (affected.isError || !pages)
    return (
      <p className="m-0 text-ui-body text-red-text" role="alert">
        {t("errorLoad")}
      </p>
    );
  if (!pages.length)
    return <p className="m-0 text-ui-body text-fg-muted">{t("findings.noEvidence")}</p>;
  return (
    <div className="grid min-w-0 gap-3">
      <ul className="m-0 grid list-none divide-y divide-border p-0">
        {pages.map((finding) => (
          <li
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
            key={finding.page.url}
          >
            <span className="min-w-0 break-all font-mono text-ui-caption">{finding.page.url}</span>
            <Button size="xs" variant="outline" onClick={() => setSelected(finding)}>
              {t("details")}
            </Button>
          </li>
        ))}
      </ul>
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

function Loading() {
  const t = useTranslations("projectSiteAudit");
  return (
    <div role="status" className="flex items-center gap-2 text-ui-caption text-fg-muted">
      <Spinner />
      {t("findings.loading")}
    </div>
  );
}
