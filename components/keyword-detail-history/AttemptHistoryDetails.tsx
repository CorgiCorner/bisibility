"use client";

import { deferralAction, deferralDetail } from "@/components/rank-runs/deferral-reason-copy";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { FormField } from "@/components/ui/FieldLabel";
import { IdChip } from "@/components/ui/IdChip";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import {
  bisibilityErrorHelpKey,
  providerErrorHelpKey,
  providerStatusFromSavedMessage,
} from "@/lib/checks/error-glossary";
import { deferralReasonCode } from "@/lib/rank-check/deferral-reason";
import type { AttemptDiagnostics, KeywordHistoryPort } from "@/lib/rank-reports/history-contract";
import type { RankReportAttempt } from "@/lib/rank-reports/records";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { projectRunRankCheckPath } from "@/lib/routing/project-runs-path";
import { docsLinkProps, MARKETING_URL } from "@/lib/site/site";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense, use } from "react";
import { HistoryDetails } from "./HistoryDetails";
import { HistoryTime } from "./HistoryTime";

const providerActivity = new Map([
  ["dataforseo", "https://app.dataforseo.com/api-errors"],
  ["serpapi", "https://serpapi.com/searches"],
]);
const followUpLinkClassName = "font-medium text-accent-text underline underline-offset-2";

type Props = Readonly<{
  attempt: RankReportAttempt;
  projectRef: ProjectRef;
  provider: string;
  readDiagnostics?: KeywordHistoryPort["readAttemptDiagnostics"];
  status: string;
  timeZone: string;
}>;

export function AttemptHistoryDetails({ readDiagnostics, ...props }: Props) {
  return (
    <HistoryDetails>
      {() => {
        if (!readDiagnostics) return <AttemptHistorySummary {...props} details={null} />;
        const details = loadAttemptDiagnostics(readDiagnostics, props.attempt.id);
        return (
          <Suspense fallback={<AttemptHistorySummary {...props} details="loading" />}>
            <LoadedAttemptHistorySummary {...props} details={details} />
          </Suspense>
        );
      }}
    </HistoryDetails>
  );
}

async function loadAttemptDiagnostics(
  read: NonNullable<Props["readDiagnostics"]>,
  checkId: string,
): Promise<AttemptDiagnostics | "unavailable"> {
  try {
    const result = await read(checkId);
    return result.ok ? result.value : "unavailable";
  } catch {
    return "unavailable";
  }
}

function LoadedAttemptHistorySummary({
  details,
  ...props
}: Props & { details: Promise<AttemptDiagnostics | "unavailable"> }) {
  return <AttemptHistorySummary {...props} details={use(details)} />;
}

function AttemptHistorySummary({
  attempt,
  details,
  projectRef,
  provider,
  status,
  timeZone,
}: Props & { details: AttemptDiagnostics | "loading" | "unavailable" | null }) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const check = useTranslations("projectRankTracker.keywordDetail.firstCheck");
  const ranks = useTranslations("projectRuns.rankRuns");
  const glossary = useTranslations("shared.checkErrors");
  const failed = attempt.status === "failed";
  const deferred =
    attempt.status === "deferred" ? deferralReasonCode(attempt.deferredReason) : null;
  const code = attempt.errorCode;
  const diagnostic = typeof details === "object" ? details : null;
  const runId = diagnostic?.runId;
  const httpStatus = failed ? diagnostic?.httpStatus : null;
  const recordedMessage = failed ? diagnostic?.message : null;
  const storedProviderStatus = failed ? diagnostic?.providerStatus : null;
  const matchedProviderStatus = storedProviderStatus
    ? null
    : providerStatusFromSavedMessage(attempt.provider, recordedMessage ?? null);
  const providerStatus = storedProviderStatus ?? matchedProviderStatus;
  const bisibilityHelp = code ? bisibilityErrorHelpKey(code) : undefined;
  const httpHelp = httpStatus
    ? providerErrorHelpKey(attempt.provider, "http", httpStatus)
    : undefined;
  const providerHelp = providerStatus
    ? providerErrorHelpKey(attempt.provider, "task", providerStatus)
    : undefined;
  const matchedFromMessage = matchedProviderStatus ? glossary("matchedFromMessage") : undefined;
  const resultUnconfirmed = failed && diagnostic?.resultUnconfirmed;
  const billing = failed && code === "provider_billing";
  const transient = failed && code === "provider_transient";
  const unconfirmed =
    failed && (code === "provider_usage_unconfirmed" || code === "send_unconfirmed");
  const providers =
    billing || (failed && (code === "provider_auth" || code === "provider_account_restricted"));
  const deferredAction = deferred ? deferralAction(deferred, projectRef) : null;
  const action = providers
    ? { href: appPath(projectRef, "providers"), label: check("openIntegrations") }
    : deferredAction
      ? { href: deferredAction.href, label: ranks(deferredAction.labelKey) }
      : null;
  const activityUrl =
    transient || unconfirmed ? providerActivity.get(attempt.provider ?? "") : undefined;
  const supportLink = (chunks: ReactNode) => (
    <a
      {...docsLinkProps(`${MARKETING_URL}/contact`, { external: true })}
      className={followUpLinkClassName}
    >
      {chunks}
    </a>
  );
  const shareDetails =
    failed &&
    !providers &&
    code !== "provider_rate_limited" &&
    code !== "organic_depth_not_covered";
  const title = (() => {
    if (resultUnconfirmed) return ranks("summary.resultNotConfirmed");
    if (billing) return t("attemptDetails.billingTitle");
    if (transient) return t("attemptDetails.transientTitle");
    if (unconfirmed) return t("attemptDetails.unconfirmedTitle");
    return status;
  })();
  const message = (() => {
    if (deferred) return deferralDetail(deferred, ranks);
    if (!failed) return null;
    if (resultUnconfirmed) return ranks("summary.unconfirmedResults", { count: 1 });
    if (billing) return t("attemptDetails.billingMessage");
    if (transient) return t("attemptDetails.transientMessage");
    if (unconfirmed) return t("attemptDetails.unconfirmedMessage");
    if (code === "provider_auth") return check("providerAuth");
    if (code === "provider_account_restricted") return check("accountRestricted");
    if (code === "provider_rate_limited") return check("rateLimited");
    if (code === "organic_depth_not_covered") return t("organicDepthNotCovered");
    return t("attemptDetails.unknownFailure");
  })();

  const diagnosticDetails = [
    `${t("attemptDetails.checkId")}: ${attempt.id}`,
    `${t("columns.provider")}: ${provider}`,
    `${t("columns.recorded")}: ${attempt.recordedAt}`,
    code ? `${t("attemptDetails.errorCode")}: ${code}` : null,
    httpStatus ? `${t("attemptDetails.httpStatus")}: ${httpStatus}` : null,
    providerStatus
      ? `${t("attemptDetails.providerStatus")}: ${providerStatus}${matchedFromMessage ? ` (${matchedFromMessage})` : ""}`
      : null,
    recordedMessage ? `${t("attemptDetails.recordedMessage")}: ${recordedMessage}` : null,
    runId ? `${t("attemptDetails.runId")}: ${runId}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid gap-3">
        <h3 className="m-0 text-sm font-semibold text-fg">{title}</h3>
        {message ? <p className="m-0">{message}</p> : null}
        {failed ? <p className="m-0">{t("attemptDetails.noSavedResult")}</p> : null}
        {shareDetails ? (
          <p className="m-0">
            {activityUrl
              ? t.rich("attemptDetails.verifyOriginal", {
                  activity: (chunks) => (
                    <a
                      {...docsLinkProps(activityUrl, { external: true })}
                      className={followUpLinkClassName}
                    >
                      {chunks}
                    </a>
                  ),
                  support: supportLink,
                })
              : t.rich("attemptDetails.shareDetails", { support: supportLink })}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 border-t border-border pt-3 min-[480px]:grid-cols-2">
        <FormField label={t("columns.provider")}>
          <span className="text-fg">{provider}</span>
        </FormField>
        <FormField label={t("attemptDetails.checkId")}>
          <IdChip className="justify-self-start" value={attempt.id} />
        </FormField>
        <FormField label={t("columns.started")}>
          <span className="text-fg">
            <HistoryTime value={attempt.startedAt} timeZone={timeZone} />
          </span>
        </FormField>
        <FormField label={t("columns.finished")}>
          <span className="text-fg">
            <HistoryTime value={attempt.finishedAt} timeZone={timeZone} />
          </span>
        </FormField>
        {code ? (
          <FormField label={t("attemptDetails.errorCode")}>
            <ErrorCodeValue
              code={code}
              help={bisibilityHelp ? glossary(bisibilityHelp) : undefined}
            />
          </FormField>
        ) : null}
        {httpStatus ? (
          <FormField label={t("attemptDetails.httpStatus")}>
            <ErrorCodeValue code={httpStatus} help={httpHelp ? glossary(httpHelp) : undefined} />
          </FormField>
        ) : null}
        {providerStatus ? (
          <FormField label={t("attemptDetails.providerStatus")} caption={matchedFromMessage}>
            <ErrorCodeValue
              code={providerStatus}
              help={providerHelp ? glossary(providerHelp) : undefined}
            />
          </FormField>
        ) : null}
        {recordedMessage ? (
          <FormField className="min-[480px]:col-span-2" label={t("attemptDetails.recordedMessage")}>
            <span className="text-fg">{recordedMessage}</span>
          </FormField>
        ) : null}
      </div>
      {details === "loading" ? (
        <p role="status" className="m-0">
          {t("reading")}
        </p>
      ) : null}
      {details === "unavailable" ? (
        <p role="status" className="m-0">
          {t("failure.unavailable")}
        </p>
      ) : null}
      {failed && diagnostic && !httpStatus && !providerStatus && !recordedMessage ? (
        <p className="m-0">{t("attemptDetails.noDiagnostics")}</p>
      ) : null}
      {action || runId || shareDetails ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {action ? (
            <Button asChild size="sm" variant="outline">
              <Link href={action.href} prefetch={false}>
                {action.label}
              </Link>
            </Button>
          ) : null}
          {runId ? (
            <Button asChild size="sm" variant="outline">
              <Link href={projectRunRankCheckPath(projectRef, runId)} prefetch={false}>
                {t("attemptDetails.viewRun")}
              </Link>
            </Button>
          ) : null}
          {shareDetails ? (
            <CopyButton
              className="font-semibold"
              label={t("attemptDetails.copyDetails")}
              showLabel
              size="md"
              text={diagnosticDetails}
              variant="outline"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ErrorCodeValue({ code, help }: { code: string; help?: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <code className="min-w-0 text-fg">{code}</code>
      {help ? <InfoTooltip size="label" text={help} /> : null}
    </div>
  );
}
