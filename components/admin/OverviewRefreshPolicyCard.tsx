"use client";

import {
  formatPolicyUsd,
  OverviewRefreshCostStrip,
} from "@/components/admin/OverviewRefreshCostStrip";
import { Button } from "@/components/ui/Button";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { Switch } from "@/components/ui/Switch";
import { saveOverviewRefreshPolicy } from "@/lib/actions/instance-features";
import {
  estimatePolicyHostedCostCents,
  type OverviewCadence,
  type OverviewRefreshPolicy,
} from "@/lib/project-overview-refresh/schema";
import { CheckCircleIcon as CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

const FREE_CADENCES: readonly OverviewCadence[] = ["off", "monthly", "weekly"];
const PAID_CADENCES: readonly OverviewCadence[] = ["off", "monthly", "weekly", "daily"];

export function OverviewRefreshPolicyCard({
  editable,
  initialPolicy,
  showCloudPolicy,
}: Readonly<{
  editable: boolean;
  initialPolicy: OverviewRefreshPolicy;
  showCloudPolicy: boolean;
}>) {
  const t = useTranslations("instanceAdmin.features.overviewRefresh");
  const freeId = useId();
  const paidId = useId();
  const capId = useId();
  const pagesId = useId();
  const [draft, setDraft] = useState<OverviewRefreshPolicy>(initialPolicy);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<"saved" | "failed" | null>(null);

  const costs = estimatePolicyHostedCostCents(draft);
  const freeCadenceOptions = FREE_CADENCES.map((value) => ({
    value,
    label: t(`cadences.${value}`),
  }));
  const paidCadenceOptions = PAID_CADENCES.map((value) => ({
    value,
    label: t(`cadences.${value}`),
  }));

  function handleSave() {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await saveOverviewRefreshPolicy(draft);
        if (result.ok) setDraft(result.policy);
        setStatus(result.ok ? "saved" : "failed");
      } catch {
        setStatus("failed");
      }
    });
  }

  return (
    <section
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-testid="overview-refresh-policy-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="grid gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-sm font-semibold text-fg">{t("title")}</h2>
            {draft.enabled ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-green-text/25 bg-green-text/10 px-2 py-0.5 text-[11px] font-medium text-green-text">
                <CheckCircle aria-hidden size={12} weight="regular" />
                {t("statusEnabled")}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-border bg-bg-inset px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                {t("statusDisabled")}
              </span>
            )}
          </div>
          {showCloudPolicy ? <p className="m-0 text-xs text-fg-muted">{t("description")}</p> : null}
        </div>
      </header>

      {showCloudPolicy ? <OverviewRefreshCostStrip policy={draft} /> : null}

      <div className="divide-y divide-border">
        <div className="px-5 py-3.5 transition-colors hover:bg-bg-subtle/40">
          <Switch
            checked={draft.enabled}
            className="w-full border-0 p-0"
            description={t("enabledDescription")}
            disabled={pending || !editable}
            label={t("enabled")}
            onChange={(event) => {
              setStatus(null);
              setDraft((prev) => ({ ...prev, enabled: event.currentTarget.checked }));
            }}
          />
        </div>
        <div className="px-5 py-3.5 transition-colors hover:bg-bg-subtle/40">
          <Switch
            checked={draft.allowProjectOptIn}
            className="w-full border-0 p-0"
            description={showCloudPolicy ? t("allowProjectOptInDescription") : undefined}
            disabled={pending || !editable}
            label={t("allowProjectOptIn")}
            onChange={(event) => {
              setStatus(null);
              setDraft((prev) => ({ ...prev, allowProjectOptIn: event.currentTarget.checked }));
            }}
          />
        </div>
      </div>

      <div className="grid gap-4 border-t border-border px-5 py-4 sm:grid-cols-2">
        {showCloudPolicy ? (
          <>
            <div className="grid gap-1.5 text-ui-caption text-fg-muted">
              <label className="text-xs font-medium text-fg" htmlFor={freeId}>
                {t("cloudFreeVerifiedCadence")}
              </label>
              <MenuSelect
                ariaLabel={t("cloudFreeVerifiedCadence")}
                disabled={pending || !editable}
                id={freeId}
                onChange={(value) => {
                  setStatus(null);
                  setDraft((prev) => ({
                    ...prev,
                    cloudFreeVerifiedCadence: value as OverviewCadence,
                  }));
                }}
                options={freeCadenceOptions}
                size="input"
                value={draft.cloudFreeVerifiedCadence}
              />
              <span className="text-[11px] text-fg-muted">
                {t("costFieldMonthly", {
                  amount: formatPolicyUsd(costs.freeMonthlyPerProjectCents),
                })}
              </span>
            </div>

            <div className="grid gap-1.5 text-ui-caption text-fg-muted">
              <label className="text-xs font-medium text-fg" htmlFor={paidId}>
                {t("cloudPaidVerifiedCadence")}
              </label>
              <MenuSelect
                ariaLabel={t("cloudPaidVerifiedCadence")}
                disabled={pending || !editable}
                id={paidId}
                onChange={(value) => {
                  setStatus(null);
                  setDraft((prev) => ({
                    ...prev,
                    cloudPaidVerifiedCadence: value as OverviewCadence,
                  }));
                }}
                options={paidCadenceOptions}
                size="input"
                value={draft.cloudPaidVerifiedCadence}
              />
              <span className="text-[11px] text-fg-muted">
                {t("costFieldMonthly", {
                  amount: formatPolicyUsd(costs.paidMonthlyPerProjectCents),
                })}
              </span>
            </div>

            <div className="grid gap-1.5 text-ui-caption text-fg-muted">
              <label className="text-xs font-medium text-fg" htmlFor={capId}>
                {t("cloudOwnerDailyCap")}
              </label>
              <input
                className="h-9 rounded-control border border-border bg-bg-elev px-3 text-ui-body tabular-nums text-fg outline-none focus:border-border-control disabled:opacity-50"
                disabled={pending || !editable}
                id={capId}
                max={50}
                min={1}
                onChange={(event) => {
                  const next = Number.parseInt(event.currentTarget.value, 10);
                  if (!Number.isFinite(next)) return;
                  setStatus(null);
                  setDraft((prev) => ({
                    ...prev,
                    cloudOwnerDailyCap: Math.max(1, Math.min(50, next)),
                  }));
                }}
                type="number"
                value={draft.cloudOwnerDailyCap}
              />
              <span className="text-[11px] text-fg-muted">
                {t("costFieldCap", {
                  daily: formatPolicyUsd(costs.ownerDailyCapMaxCents),
                  monthly: formatPolicyUsd(costs.ownerMonthlyCapMaxCents),
                })}
              </span>
            </div>
          </>
        ) : null}
        <div className="grid gap-1.5 text-ui-caption text-fg-muted">
          <label className="text-xs font-medium text-fg" htmlFor={pagesId}>
            {t("defaultSiteAuditMaxPages")}
          </label>
          <input
            className="h-9 rounded-control border border-border bg-bg-elev px-3 text-ui-body tabular-nums text-fg outline-none focus:border-border-control disabled:opacity-50"
            disabled={pending || !editable}
            id={pagesId}
            max={250}
            min={5}
            onChange={(event) => {
              const next = Number.parseInt(event.currentTarget.value, 10);
              if (!Number.isFinite(next)) return;
              setStatus(null);
              setDraft((prev) => ({
                ...prev,
                defaultSiteAuditMaxPages: Math.max(5, Math.min(250, next)),
              }));
            }}
            type="number"
            value={draft.defaultSiteAuditMaxPages}
          />
          <span className="text-[11px] text-fg-muted">
            {t("costAuditHint", { pages: draft.defaultSiteAuditMaxPages })}
          </span>
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg-subtle/40 px-5 py-3">
        <p
          className="m-0 min-h-4 text-xs text-fg-muted"
          role={status === "failed" ? "alert" : "status"}
        >
          {pending
            ? t("saving")
            : status === "saved"
              ? t("saved")
              : status === "failed"
                ? t("failed")
                : ""}
        </p>
        <Button
          disabled={pending || !editable}
          onClick={handleSave}
          size="md"
          type="button"
          variant="primary"
        >
          {t("save")}
        </Button>
      </footer>
    </section>
  );
}
