"use client";

import {
  estimatePolicyHostedCostCents,
  type OverviewRefreshPolicy,
} from "@/lib/project-overview-refresh/schema";
import { useTranslations } from "next-intl";

export function formatPolicyUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function OverviewRefreshCostStrip({
  policy,
}: Readonly<{
  policy: OverviewRefreshPolicy;
}>) {
  const t = useTranslations("instanceAdmin.features.overviewRefresh");
  const costs = estimatePolicyHostedCostCents(policy);

  return (
    <div className="grid grid-cols-2 gap-px border-b border-border bg-border lg:grid-cols-4">
      <div className="flex flex-col justify-between gap-1.5 bg-bg-elev px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-fg-muted">
          <span>{t("costFreeLabel")}</span>
          <span className="rounded bg-bg-inset px-1.5 py-0.5 text-[10px] text-fg-muted">
            {t(`cadences.${policy.cloudFreeVerifiedCadence}`)}
          </span>
        </div>
        <span
          className="text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg"
          data-testid="policy-cost-free"
        >
          {t("costPerMonth", { amount: formatPolicyUsd(costs.freeMonthlyPerProjectCents) })}
        </span>
        <span className="text-[11px] text-fg-muted">
          {policy.enabled
            ? t("costRunsPerMonth", { runs: costs.freeRunsPerMonth })
            : t("costPaused")}
        </span>
      </div>

      <div className="flex flex-col justify-between gap-1.5 bg-bg-elev px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-fg-muted">
          <span>{t("costPaidLabel")}</span>
          <span className="rounded bg-bg-inset px-1.5 py-0.5 text-[10px] text-fg-muted">
            {t(`cadences.${policy.cloudPaidVerifiedCadence}`)}
          </span>
        </div>
        <span
          className="text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg"
          data-testid="policy-cost-paid"
        >
          {t("costPerMonth", { amount: formatPolicyUsd(costs.paidMonthlyPerProjectCents) })}
        </span>
        <span className="text-[11px] text-fg-muted">
          {policy.enabled
            ? t("costRunsPerMonth", { runs: costs.paidRunsPerMonth })
            : t("costPaused")}
        </span>
      </div>

      <div className="flex flex-col justify-between gap-1.5 bg-bg-elev px-4 py-3.5">
        <span className="text-[11px] font-medium text-fg-muted">{t("costDailyCapLabel")}</span>
        <span
          className="text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg"
          data-testid="policy-cost-cap"
        >
          {t("costPerDay", { amount: formatPolicyUsd(costs.ownerDailyCapMaxCents) })}
        </span>
        <span className="text-[11px] text-fg-muted">
          {policy.enabled
            ? t("costMonthlyCapHint", {
                amount: formatPolicyUsd(costs.ownerMonthlyCapMaxCents),
              })
            : t("costPaused")}
        </span>
      </div>

      <div className="flex flex-col justify-between gap-1.5 bg-bg-elev px-4 py-3.5">
        <span className="text-[11px] font-medium text-fg-muted">{t("costAuditLabel")}</span>
        <span className="text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-green-text">
          {t("costZero")}
        </span>
        <span className="text-[11px] text-fg-muted">
          {t("costAuditHint", { pages: policy.defaultSiteAuditMaxPages })}
        </span>
      </div>
    </div>
  );
}
