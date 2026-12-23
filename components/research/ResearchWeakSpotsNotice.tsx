"use client";

import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import { budgetDenialReason } from "@/lib/metering/budget-denial";
import { appPath } from "@/lib/routing/app-path";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { DiagnosticsBanner } from "./research-diagnostics";
import type { WeakSpotFailure, WeakSpotNotice } from "./weak-spot-controls";

type FailureCopy = {
  details?: string[];
  link?: { label: string; path: string };
  title: string;
};

function useFailureCopy() {
  const state = useTranslations("projectResearch.state");
  const weak = useTranslations("projectResearch.weakSpots");
  const errors = useTranslations("shared.errors");
  const payment = useTranslations("shared.actionPayment");
  const limits = useTranslations("shared.measurementSettings.blocks");

  return (failure: WeakSpotFailure): FailureCopy => {
    const retry = { title: state("failureTitle") };
    switch (failure.reason) {
      case "account_restricted":
        return {
          details: [state("accountRestrictedDescription")],
          title: state("accountRestrictedTitle"),
        };
      case "no_source":
      case "own_credentials_required":
        return {
          details: [state("connectDescription")],
          link: { label: state("connectAction"), path: "providers" },
          title: state("connectTitle"),
        };
      case "needs_reauth":
        return {
          details: [state("reauthDescription")],
          link: { label: state("reauthAction"), path: "providers" },
          title: state("reauthTitle"),
        };
      case "budget_exhausted": {
        const denial = budgetDenialReason(failure);
        if (denial === "budget_missing") return { title: errors("budgetMissing") };
        if (denial) return { title: errors("usageReconciliationRequired") };
        return {
          link: { label: state("budgetAction"), path: "settings#provider-usage" },
          title: state("budgetTitle"),
        };
      }
      case "wallet_budget_exhausted":
        return { title: errors("walletBudgetExhausted") };
      case "insufficient_credits":
        return { title: payment("insufficientCredits") };
      case "cost_limit_exceeded":
        return { title: limits("cost_limit_exceeded") };
      case "rate_limited":
        return { title: errors("rateLimited") };
      case "in_progress":
        return { title: weak("inProgress") };
      case "unsupported_location":
        return { title: state("unsupportedTitle") };
      case "payment_quote_changed":
      case "payment_quote_expired":
      case "payment_quote_required":
        return { title: payment("expired") };
      case "payment_unavailable":
        return { title: payment("unavailable") };
      case "lookup_failed":
      case "payment_already_executed":
        return { ...retry, details: [payment("unknown"), payment("requestUnconfirmed")] };
      default:
        return retry;
    }
  };
}

function FailureMessage({
  failure,
  projectId,
}: Readonly<{ failure: WeakSpotFailure; projectId?: string }>) {
  const copy = useFailureCopy()(failure);
  const receipt = "payment" in failure ? failure.payment : undefined;
  return (
    <>
      <strong className="font-semibold text-fg">{copy.title}</strong>
      {copy.details?.map((detail) => (
        <span key={detail}>{detail}</span>
      ))}
      {copy.link && projectId ? (
        <Link
          className="font-semibold text-accent-text hover:underline"
          href={appPath(projectId, copy.link.path)}
        >
          {copy.link.label}
        </Link>
      ) : null}
      {receipt ? <PaymentChargeLine payment={receipt} /> : null}
    </>
  );
}

export function ResearchWeakSpotsNotice({
  notice,
  onDismiss,
  projectId,
}: Readonly<{ notice: WeakSpotNotice; onDismiss: () => void; projectId?: string }>) {
  const t = useTranslations("projectResearch.weakSpots");
  const diagnostics = useTranslations("projectResearch.diagnostics");
  return (
    <div data-testid="weak-spots-notice" role="status">
      <DiagnosticsBanner dismissLabel={diagnostics("dismiss")} onDismiss={onDismiss} tone="warning">
        {notice.kind === "failure" ? (
          <FailureMessage failure={notice.failure} projectId={projectId} />
        ) : null}
        {notice.kind === "result" && notice.failed > 0 ? (
          <span>{t("partial", { failed: notice.failed, total: notice.total })}</span>
        ) : null}
        {notice.kind === "result" && notice.stopped ? (
          <FailureMessage failure={notice.stopped} projectId={projectId} />
        ) : null}
        {notice.kind === "result" && notice.ranksUnavailable && !notice.stopped ? (
          <span>{t("unavailable")}</span>
        ) : null}
      </DiagnosticsBanner>
    </div>
  );
}
