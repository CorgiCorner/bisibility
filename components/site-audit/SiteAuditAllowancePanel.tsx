"use client";

import { DomainVerificationCard } from "@/components/settings/general/DomainVerificationCard";
import { readDomainConnectReturn } from "@/components/settings/general/domain-connect-return";
import { Button } from "@/components/ui/Button";
import type { verificationResource } from "@/lib/domain-verification/service";
import { appPath } from "@/lib/routing/app-path";
import {
  type ActiveSiteAudit,
  atSiteAuditConcurrencyLimit,
  type SiteAuditAllowance,
} from "@/lib/site-audit/allowance";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useState, useTransition } from "react";

export type SiteAuditVerification = {
  projectId: string;
  initial: ReturnType<typeof verificationResource>;
  gscInstallHref?: string | null;
  providersHref?: string;
  onVerified: () => void;
};

export function SiteAuditAllowancePanel({
  allowance,
  requested,
  verification,
  readActiveAudits,
}: Readonly<{
  allowance: SiteAuditAllowance;
  requested: number;
  verification?: SiteAuditVerification;
  readActiveAudits?: () => Promise<ActiveSiteAudit[]>;
}>) {
  const t = useTranslations("projectSiteAudit");
  const format = useFormatter();
  const [showVerification, setShowVerification] = useState(
    () => allowance.verification === "unverified" && allowance.maxPages === 0,
  );
  // The verification card reads the return marker, so it has to be open after a return.
  useEffect(() => {
    if (readDomainConnectReturn(window.location.href)) setShowVerification(true);
  }, []);
  const concurrent = atSiteAuditConcurrencyLimit(allowance);
  const selectedPlan =
    !concurrent && requested > allowance.maxPages
      ? allowance.alternatives.find((plan) => plan.maxPages >= requested)
      : undefined;
  const verifyMore =
    allowance.verification === "unverified" &&
    !concurrent &&
    allowance.verifiedMaxPages > allowance.maxPages &&
    (!selectedPlan || requested <= allowance.verifiedMaxPages);
  return (
    <div className="grid min-w-0 gap-2 text-ui-caption text-fg-muted">
      <p className="m-0">
        {t("allowance.available", { limit: allowance.maxPages })}
        {allowance.poolRemaining !== null ? (
          <>
            {" "}
            ·{" "}
            {t(allowance.trial ? "allowance.trialRemaining" : "allowance.remaining", {
              count: allowance.poolRemaining,
            })}
          </>
        ) : null}
      </p>
      {allowance.verification !== "disabled" ? (
        <p className="m-0">
          {t(allowance.verification === "verified" ? "allowance.verified" : "allowance.unverified")}
        </p>
      ) : null}
      {allowance.poolRemaining === 0 && allowance.poolResetsAt ? (
        <p className="m-0">
          {t(allowance.trial ? "allowance.trialEnds" : "allowance.resets", {
            date: format.dateTime(new Date(allowance.poolResetsAt), {
              dateStyle: "medium",
              timeZone: "UTC",
            }),
          })}
        </p>
      ) : null}
      {concurrent ? (
        <div className="grid justify-items-start gap-2">
          <p className="m-0" role="status">
            {t("allowance.active", { count: allowance.activeAudits })}
          </p>
          {readActiveAudits ? <ActiveAudits read={readActiveAudits} /> : null}
        </div>
      ) : null}
      {verifyMore ? (
        verification ? (
          <div className="grid justify-items-start gap-2">
            {allowance.maxPages === 0 ? (
              <p className="m-0 text-fg">
                {t("allowance.verifyPrompt", { limit: allowance.verifiedMaxPages })}
              </p>
            ) : null}
            <Button
              size="input"
              variant="outline"
              aria-expanded={showVerification}
              onClick={() => setShowVerification(!showVerification)}
            >
              {t("allowance.verify")}
            </Button>
          </div>
        ) : (
          <p className="m-0">{t("allowance.askAdmin")}</p>
        )
      ) : null}
      {showVerification && verifyMore && verification ? (
        <DomainVerificationCard
          projectId={verification.projectId}
          initial={verification.initial}
          gscInstallHref={verification.gscInstallHref ?? undefined}
          providersHref={verification.providersHref}
          canEdit
          onVerified={verification.onVerified}
        />
      ) : null}
      {selectedPlan && !verifyMore ? (
        <div className="grid justify-items-start gap-2">
          <p className="m-0">
            {t("allowance.upgrade", {
              plan: selectedPlan.name,
              pages: selectedPlan.perAudit,
              pool: selectedPlan.monthlyPool,
            })}
          </p>
          <Button
            href="/pricing"
            target="_blank"
            rel="noopener noreferrer"
            size="input"
            variant="outline"
          >
            {t("allowance.compare")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ActiveAudits({ read }: Readonly<{ read: () => Promise<ActiveSiteAudit[]> }>) {
  const t = useTranslations("projectSiteAudit");
  const detailId = useId();
  const [expanded, setExpanded] = useState(false);
  const [rows, setRows] = useState<ActiveSiteAudit[] | null>();
  const [loading, transition] = useTransition();
  function toggle() {
    if (loading) return;
    setExpanded(!expanded);
    if (!expanded)
      transition(async () => {
        try {
          setRows(await read());
        } catch {
          setRows(null);
        }
      });
  }
  return (
    <>
      <Button
        size="input"
        variant="outline"
        aria-controls={expanded ? detailId : undefined}
        aria-expanded={expanded}
        aria-disabled={loading || undefined}
        onClick={toggle}
      >
        {t("allowance.viewActive")}
      </Button>
      {expanded ? (
        <div className="min-w-0 w-full" id={detailId}>
          {loading || rows === undefined ? (
            <p className="m-0" role="status">
              {t("allowance.loadingActive")}
            </p>
          ) : rows === null ? (
            <p className="m-0" role="alert">
              {t("errorLoad")}
            </p>
          ) : rows.length === 0 ? (
            <p className="m-0">{t("allowance.noVisibleActive")}</p>
          ) : (
            <ul className="m-0 grid min-w-0 list-none divide-y divide-border rounded-control border border-border px-3">
              {rows.map((row) => (
                <li
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
                  key={row.id}
                >
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="break-words text-fg" id={`${detailId}-${row.id}`}>
                      {row.projectName}
                    </span>
                    <span>
                      {t(`runStates.${row.state}`)}
                      {row.kind === "recheck" ? ` · ${t("recheck.action")}` : null}
                    </span>
                  </span>
                  <Button
                    aria-describedby={`${detailId}-${row.id}`}
                    href={`${appPath(row.projectId, "site-audit")}${row.reportId ? `?audit=${encodeURIComponent(row.reportId)}` : ""}`}
                    size="input"
                    variant="ghost"
                  >
                    {t("findings.openReport")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </>
  );
}
