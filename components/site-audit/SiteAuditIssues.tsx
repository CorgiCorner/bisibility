"use client";

import { AppDrawer } from "@/components/ui/AppDrawer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import {
  auditIssueOverviewFromPages,
  auditIssueRule,
  type SiteAuditIssueOverview,
  type SiteAuditIssuePage,
  type SiteAuditRule,
  type SiteAuditSeverity,
  siteAuditRuleSeverity,
} from "@/lib/site-audit/issue-overview";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import { cn } from "@/lib/ui/cn";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SiteAuditAffectedPages } from "./SiteAuditAffectedPagesDrawer";
import type { SiteAuditRecheckActions } from "./SiteAuditIssueEvidence";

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
    urlQuery?: string;
  }) => Promise<{ pages: SiteAuditIssuePage[]; next: number | null } | null>;
};

export function SiteAuditIssues({
  actions,
  domain,
  initialIssue,
  initialSeverity,
  projectId,
  report,
  active,
}: Readonly<{
  actions?: SiteAuditIssueActions;
  domain?: string;
  initialIssue?: SiteAuditRule;
  initialSeverity?: "all" | SiteAuditSeverity;
  projectId: string;
  report: SavedSiteAudit;
  active: boolean;
}>) {
  const t = useTranslations("projectSiteAudit");
  const [rule, setRule] = useState<SiteAuditRule | null>(initialIssue ?? null);
  const [issueOpen, setIssueOpen] = useState(Boolean(initialIssue));
  const [severity, setSeverity] = useState<"all" | SiteAuditSeverity>(initialSeverity ?? "all");
  const [query, setQuery] = useState("");
  const revision = report.result.completedAt;
  const scope = { projectId, reportId: report.id, expectedAt: revision };
  const overview = useQuery({
    queryKey: ["site-audit-issues", projectId, report.id, revision],
    queryFn: () => actions?.overview(scope) ?? null,
    enabled: Boolean(actions) && !active,
    staleTime: Infinity,
  });
  const result = actions ? overview.data : auditIssueOverviewFromPages(report.result.pages);
  if (active) {
    return (
      <Card>
        <p role="status" className="m-0 text-ui-body text-fg-muted">
          {t("findings.pending")}
        </p>
      </Card>
    );
  }
  if (actions && overview.isPending) {
    return (
      <div role="status" className="flex items-center gap-2 text-ui-caption text-fg-muted">
        <Spinner />
        {t("findings.loading")}
      </div>
    );
  }
  if (overview.isError || !result) {
    return (
      <p role="alert" className="m-0 text-ui-body text-red-text">
        {t("errorLoad")}
      </p>
    );
  }

  const counts = { error: 0, info: 0, warning: 0 };
  for (const group of result.groups) counts[siteAuditRuleSeverity(group.rule)] += 1;
  const normalizedQuery = query.trim().toLowerCase();
  const matchingUrlRules = new Set<SiteAuditRule>();
  if (normalizedQuery) {
    for (const page of report.result.pages) {
      if (
        page.url.toLowerCase().includes(normalizedQuery) ||
        page.finalUrl.toLowerCase().includes(normalizedQuery)
      ) {
        for (const issue of page.issues) {
          matchingUrlRules.add(auditIssueRule(issue, page.status));
        }
      }
    }
  }
  const filteredGroups = result.groups.filter((group) => {
    if (severity !== "all" && siteAuditRuleSeverity(group.rule) !== severity) return false;
    if (!normalizedQuery) return true;
    return (
      t(`findings.rules.${group.rule}`).toLowerCase().includes(normalizedQuery) ||
      group.rule.toLowerCase().includes(normalizedQuery) ||
      matchingUrlRules.has(group.rule)
    );
  });

  const severityFilters: { id: "all" | SiteAuditSeverity; count: number }[] = [
    { id: "all", count: result.groups.length },
    { id: "error", count: counts.error },
    { id: "warning", count: counts.warning },
    { id: "info", count: counts.info },
  ];

  return (
    <>
      <Card className="grid gap-3">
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
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <fieldset
                aria-label={t("findings.severityFilter.ariaLabel")}
                className="m-0 flex flex-wrap gap-1.5 border-0 p-0"
              >
                {severityFilters.map((item) => (
                  <button
                    aria-pressed={severity === item.id}
                    className={cn(
                      "cursor-pointer rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors",
                      severity === item.id
                        ? "border-border-control bg-bg-subtle text-fg"
                        : "border-border bg-transparent text-fg-muted hover:text-fg",
                    )}
                    key={item.id}
                    onClick={() => setSeverity(item.id)}
                    type="button"
                  >
                    {t(`findings.severityFilter.${item.id}`, { count: item.count })}
                  </button>
                ))}
              </fieldset>
              <ToolbarSearch
                className="w-full sm:w-64"
                id={`site-audit-issues-search-${report.id}`}
                label={t("findings.searchPlaceholder")}
                onChange={setQuery}
                placeholder={t("findings.searchPlaceholder")}
                value={query}
                variant="outlined"
              />
            </div>
            {filteredGroups.length ? (
              <ul className="m-0 grid list-none divide-y divide-border p-0">
                {filteredGroups.map((group) => {
                  const itemRule = group.rule;
                  const count = group.count;
                  return (
                    <li
                      className="grid justify-items-start gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                      key={itemRule}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words text-ui-body font-medium">
                            {t(`findings.rules.${itemRule}`)}
                          </span>
                          {group.changeStatus === "new" ? (
                            <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-red-text">
                              {t("findings.diff.new")}
                            </span>
                          ) : group.delta ? (
                            <span
                              className={`font-sans text-[11px] font-medium tabular-nums ${
                                group.delta > 0 ? "text-red-text" : "text-green-text"
                              }`}
                            >
                              {group.delta > 0 ? `+${group.delta}` : group.delta}
                            </span>
                          ) : null}
                        </div>
                        {group.impact ? (
                          <div className="flex flex-wrap gap-2 text-[11px] text-fg-muted">
                            {group.impact.clicks > 0 ? (
                              <span>
                                {t("findings.impact.clicks", { count: group.impact.clicks })}
                              </span>
                            ) : null}
                            {group.impact.top10Keywords > 0 ? (
                              <span>
                                {t("findings.impact.top10", { count: group.impact.top10Keywords })}
                              </span>
                            ) : null}
                            {group.impact.aiCitations > 0 ? (
                              <span>
                                {t("findings.impact.aiCitations", {
                                  count: group.impact.aiCitations,
                                })}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      {report.result.detailsExpiredAt ? (
                        <span className="text-ui-caption text-fg-muted">
                          {t("findings.affected", { count })}
                        </span>
                      ) : (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setRule(itemRule);
                            setIssueOpen(true);
                          }}
                        >
                          {t("findings.affected", { count })}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="m-0 text-ui-body text-fg-muted">{t("findings.noMatchingIssues")}</p>
            )}
            {result.diff?.resolvedRules.length ? (
              <div className="border-t border-border pt-2.5 text-ui-caption text-fg-muted">
                <span className="font-medium text-green-text">
                  {t("findings.diff.resolvedTitle")}:
                </span>{" "}
                {result.diff.resolvedRules
                  .slice(0, 5)
                  .map((r) => `${t(`findings.rules.${r.rule}`)} (${r.previousCount})`)
                  .join(" · ")}
              </div>
            ) : null}
          </>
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
          <SiteAuditAffectedPages
            actions={actions}
            domain={domain}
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
