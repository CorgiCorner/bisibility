"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";
import type { SiteAuditRule, SiteAuditSeverity } from "@/lib/site-audit/issue-overview";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { type SiteAuditIssueActions, SiteAuditIssues } from "./SiteAuditIssues";

export type SiteAuditHistoryItem = { id: string; title: string; createdAt: string };

export function SiteAuditReportPanel({
  active,
  busy,
  domain,
  history,
  initialIssue,
  initialSeverity,
  initialTab,
  issueActions,
  onOpen,
  pages,
  projectId,
  report,
}: Readonly<{
  active: boolean;
  busy: boolean;
  domain?: string;
  history: SiteAuditHistoryItem[];
  initialIssue?: SiteAuditRule;
  initialSeverity?: "all" | SiteAuditSeverity;
  initialTab?: "issues" | "pages" | "history";
  issueActions?: SiteAuditIssueActions;
  onOpen: (id: string) => void;
  pages: ReactNode;
  projectId: string;
  report: SavedSiteAudit;
}>) {
  const t = useTranslations("projectSiteAudit");
  const format = useFormatter();
  const [tab, setTab] = useState<"issues" | "pages" | "history">(initialTab ?? "issues");
  const panelId = useId();
  return (
    <div className="grid min-w-0 gap-3">
      <Tabs
        ariaLabel={t("findings.reportViews")}
        options={
          [
            { value: "issues", label: t("findings.issues") },
            { value: "pages", label: t("findings.pages") },
            { value: "history", label: t("findings.history") },
          ] as const
        }
        value={tab}
        onChange={setTab}
        panelId={panelId}
      />
      <div
        className="min-w-0"
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-${tab}-tab`}
      >
        {report.result.detailsExpiredAt && tab !== "history" ? (
          <p className="m-0 mb-3 text-ui-caption text-fg-muted" role="status">
            {t("detailsExpired", {
              date: format.dateTime(new Date(report.result.detailsExpiredAt), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })}
          </p>
        ) : null}
        {tab === "issues" ? (
          <SiteAuditIssues
            key={report.id}
            actions={issueActions}
            domain={domain}
            initialIssue={initialIssue}
            initialSeverity={initialSeverity}
            projectId={projectId}
            report={report}
            active={active}
          />
        ) : tab === "pages" ? (
          pages
        ) : (
          <Card>
            {history.length ? (
              <ul className="m-0 grid list-none divide-y divide-border p-0">
                {history.map((entry) => (
                  <li
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2"
                    key={entry.id}
                  >
                    <span className="min-w-0 text-ui-body">
                      {format.dateTime(new Date(entry.createdAt), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                    {entry.id === report.id ? (
                      <span className="text-ui-caption text-fg-muted">
                        {t("findings.currentReport")}
                      </span>
                    ) : (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          onOpen(entry.id);
                          setTab("issues");
                        }}
                      >
                        {t("findings.openReport")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-ui-body text-fg-muted">{t("findings.noHistory")}</p>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
