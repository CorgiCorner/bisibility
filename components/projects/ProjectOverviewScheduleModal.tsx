"use client";

import { Button } from "@/components/ui/Button";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import {
  type ProjectOverviewScheduleSnapshot,
  readProjectOverviewScheduleAction,
  saveProjectOverviewScheduleAction,
} from "@/lib/actions/project-overview-schedule";
import {
  estimateMonthlyOverviewCostCents,
  type ProjectBacklinksCadence,
  type ProjectDomainOverviewCadence,
  resolveDomainOverviewScheduleMode,
  type SiteAuditCadence,
} from "@/lib/project-overview-refresh/schema";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";

export function ProjectOverviewScheduleModal({
  onClose,
  project,
}: Readonly<{
  onClose: () => void;
  project: ProjectOverviewItem | null;
}>) {
  const t = useTranslations("shell.projectsOverview.schedule");
  const domainId = useId();
  const backlinksId = useId();
  const auditId = useId();
  const pagesId = useId();

  const [snapshot, setSnapshot] = useState<ProjectOverviewScheduleSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [domainOverviewCadence, setDomainOverviewCadence] =
    useState<ProjectDomainOverviewCadence>("inherit");
  const [backlinksCadence, setBacklinksCadence] = useState<ProjectBacklinksCadence>("off");
  const [siteAuditCadence, setSiteAuditCadence] = useState<SiteAuditCadence>("off");
  const [siteAuditMaxPages, setSiteAuditMaxPages] = useState(25);

  useEffect(() => {
    if (!project) {
      setSnapshot(null);
      setLoadFailed(false);
      setErrorCode(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    setErrorCode(null);
    readProjectOverviewScheduleAction({ projectId: project.publicId })
      .then((data) => {
        if (cancelled) return;
        setSnapshot(data);
        setDomainOverviewCadence(data.schedule.domainOverviewCadence);
        setBacklinksCadence(data.schedule.backlinksCadence);
        setSiteAuditCadence(data.schedule.siteAuditCadence);
        setSiteAuditMaxPages(
          data.schedule.siteAuditMaxPages ?? data.policy.defaultSiteAuditMaxPages,
        );
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project]);

  const resolution = useMemo(() => {
    if (!snapshot) return null;
    return resolveDomainOverviewScheduleMode({
      cadence: domainOverviewCadence,
      isCloud: snapshot.isCloud,
      isVerified: snapshot.isVerified,
      isPaid: snapshot.isPaid,
      policy: snapshot.policy,
    });
  }, [domainOverviewCadence, snapshot]);

  const costEstimate = useMemo(() => {
    if (!resolution) return null;
    return estimateMonthlyOverviewCostCents({
      domainOverviewFunding: resolution.funding,
      domainOverviewCadence: resolution.effectiveCadence,
      backlinksCadence,
    });
  }, [backlinksCadence, resolution]);

  async function handleSave() {
    if (!project || !snapshot) return;
    setSaving(true);
    setErrorCode(null);
    try {
      const result = await saveProjectOverviewScheduleAction({
        projectId: project.publicId,
        domainOverviewCadence,
        backlinksCadence,
        siteAuditCadence,
        siteAuditMaxPages: siteAuditCadence === "off" ? null : siteAuditMaxPages,
      });
      if (!result.ok) {
        setErrorCode(result.reason);
        return;
      }
      onClose();
    } catch {
      setErrorCode("save_failed");
    } finally {
      setSaving(false);
    }
  }

  const optInAllowed = Boolean(snapshot?.policy.enabled && snapshot?.policy.allowProjectOptIn);

  return (
    <Modal
      description={
        project ? t("description", { domain: project.domain || project.name }) : undefined
      }
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button disabled={saving} onClick={onClose} size="sm" type="button" variant="ghost">
            {t("cancel")}
          </Button>
          <Button
            disabled={loading || loadFailed || !snapshot || saving}
            onClick={handleSave}
            size="sm"
            type="button"
            variant="primary"
          >
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      }
      onClose={onClose}
      open={project !== null}
      size="md"
      title={t("title")}
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : loadFailed || !snapshot || !resolution || !costEstimate ? (
        <p className="m-0 text-ui-body text-red-text" role="alert">
          {t("loadFailed")}
        </p>
      ) : (
        <div className="grid gap-4">
          {!snapshot.policy.enabled ? (
            <p
              className="m-0 rounded-control border border-border bg-bg-subtle px-3 py-2 text-ui-caption text-fg-muted"
              role="status"
            >
              {t("disabledByAdmin")}
            </p>
          ) : null}

          <div className="grid gap-1.5">
            <label className="text-ui-caption font-medium text-fg" htmlFor={domainId}>
              {t("domainOverviewLabel")}
            </label>
            <MenuSelect
              ariaLabel={t("domainOverviewLabel")}
              disabled={saving || !snapshot.policy.enabled}
              id={domainId}
              onChange={(value) => setDomainOverviewCadence(value as ProjectDomainOverviewCadence)}
              options={[
                {
                  value: "inherit",
                  label:
                    resolution.includedCadence === "off"
                      ? t("domainOverviewInheritOff")
                      : t("domainOverviewInheritIncluded", {
                          cadence: t(`cadences.${resolution.includedCadence}`),
                        }),
                },
                { value: "off", label: t("cadences.off") },
                {
                  value: "monthly",
                  label: t("cadences.monthly"),
                  disabled:
                    !optInAllowed &&
                    resolution.includedCadence !== "monthly" &&
                    resolution.includedCadence !== "weekly",
                },
                {
                  value: "weekly",
                  label: t("cadences.weekly"),
                  disabled:
                    !optInAllowed &&
                    resolution.includedCadence !== "weekly" &&
                    resolution.includedCadence !== "daily",
                },
                {
                  value: "daily",
                  label: t("cadences.daily"),
                  disabled: !optInAllowed && resolution.includedCadence !== "daily",
                },
              ]}
              size="input"
              value={domainOverviewCadence}
            />
            <p className="m-0 text-ui-caption text-fg-muted">
              {resolution.funding === "plan_included"
                ? t("fundingIncluded")
                : resolution.funding === "project_provider"
                  ? t("fundingProjectProvider")
                  : t("fundingOff")}
            </p>
          </div>

          <div className="grid gap-1.5">
            <label className="text-ui-caption font-medium text-fg" htmlFor={backlinksId}>
              {t("backlinksLabel")}
            </label>
            <MenuSelect
              ariaLabel={t("backlinksLabel")}
              disabled={saving || !optInAllowed}
              id={backlinksId}
              onChange={(value) => setBacklinksCadence(value as ProjectBacklinksCadence)}
              options={[
                { value: "off", label: t("cadences.off") },
                { value: "monthly", label: t("cadences.monthly") },
              ]}
              size="input"
              value={backlinksCadence}
            />
            <p className="m-0 text-ui-caption text-fg-muted">{t("backlinksHint")}</p>
          </div>

          <div className="grid gap-1.5">
            <label className="text-ui-caption font-medium text-fg" htmlFor={auditId}>
              {t("siteAuditLabel")}
            </label>
            <MenuSelect
              ariaLabel={t("siteAuditLabel")}
              disabled={saving || !optInAllowed}
              id={auditId}
              onChange={(value) => setSiteAuditCadence(value as SiteAuditCadence)}
              options={[
                { value: "off", label: t("cadences.off") },
                { value: "weekly", label: t("cadences.weekly") },
                { value: "monthly", label: t("cadences.monthly") },
              ]}
              size="input"
              value={siteAuditCadence}
            />
            {siteAuditCadence !== "off" ? (
              <div className="mt-1 flex items-center justify-between gap-3">
                <label className="text-ui-caption text-fg-muted" htmlFor={pagesId}>
                  {t("siteAuditMaxPagesLabel")}
                </label>
                <input
                  className="h-8 w-24 rounded-control border border-border bg-bg-elev px-2.5 text-ui-caption tabular-nums text-fg outline-none focus:border-border-control"
                  disabled={saving}
                  id={pagesId}
                  max={250}
                  min={5}
                  onChange={(event) => {
                    const next = Number.parseInt(event.currentTarget.value, 10);
                    if (Number.isFinite(next)) {
                      setSiteAuditMaxPages(Math.max(5, Math.min(250, next)));
                    }
                  }}
                  type="number"
                  value={siteAuditMaxPages}
                />
              </div>
            ) : null}
            {siteAuditCadence !== "off" && !snapshot.siteAuditWorkerReady ? (
              <p className="m-0 text-ui-caption text-fg-muted">{t("siteAuditWorkerHint")}</p>
            ) : null}
          </div>

          <div className="flex items-center justify-between rounded-control border border-border bg-bg-subtle px-3 py-2.5">
            <span className="text-ui-caption text-fg-muted">{t("estimatedMonthlyCost")}</span>
            <span className="text-ui-body font-semibold tabular-nums text-fg">
              {costEstimate.totalMonthlyCents === 0
                ? t("costZero")
                : t("costEstimateMonthly", {
                    amount: `$${(costEstimate.totalMonthlyCents / 100).toFixed(2)}`,
                  })}
            </span>
          </div>

          {errorCode ? (
            <p className="m-0 text-ui-caption text-red-text" role="alert">
              {errorCode === "opt_in_disabled" ? t("optInDisabledError") : t("saveFailed")}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
