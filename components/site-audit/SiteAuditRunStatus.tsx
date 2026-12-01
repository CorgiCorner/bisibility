"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { appPath } from "@/lib/routing/app-path";
import type { SavedSiteAudit } from "@/lib/site-audit/schema";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function SiteAuditRunStatus({
  busy,
  cancel,
  resume,
  projectId,
  run,
}: Readonly<{
  busy: boolean;
  cancel?: () => void;
  resume?: () => void;
  projectId: string;
  run: NonNullable<SavedSiteAudit["run"]>;
}>) {
  const t = useTranslations("projectSiteAudit");
  const state =
    (["queued", "running", "paused", "complete", "stopped", "failed", "cancelled"] as const).find(
      (state) => state === run.state,
    ) ?? "unknown";
  const reason = (
    [
      "page_budget",
      "monthly_pool",
      "unverified_cap",
      "origin_throttled",
      "unverified_origin_window",
      "time_limit",
      "error",
    ] as const
  ).find((reason) => reason === run.stopReason);
  return (
    <Card className="grid gap-2">
      <p className="m-0 text-ui-body text-fg-muted" role="status">
        {t("runProgress", {
          state: t(`runStates.${state}`),
          pages: run.pagesCrawled,
          budget: run.budgetPages,
        })}
      </p>
      {reason ? (
        <p className="m-0 text-ui-caption text-fg-muted">{t(`runStopReasons.${reason}`)}</p>
      ) : null}
      {run.discoveryLimited ? (
        <p className="m-0 text-ui-caption text-fg-muted">{t("discoveryLimited")}</p>
      ) : null}
      {run.resumeExpired && state !== "complete" && run.stopReason !== "discovery_limit" ? (
        <p className="m-0 text-ui-caption text-fg-muted">{t("resumeExpired")}</p>
      ) : null}
      {run.stopReason === "unverified_cap" || run.stopReason === "unverified_origin_window" ? (
        <p className="m-0 text-ui-caption">
          <Link href={appPath(projectId, "settings", "general")}>{t("verifyDomain")}</Link>
        </p>
      ) : null}
      {cancel || resume ? (
        <div className="flex flex-wrap gap-2">
          {cancel ? (
            <Button size="xs" variant="secondary" disabled={busy} onClick={cancel}>
              {t("cancelRun")}
            </Button>
          ) : null}
          {resume ? (
            <Button size="xs" variant="secondary" disabled={busy} onClick={resume}>
              {t("resumeRun")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
