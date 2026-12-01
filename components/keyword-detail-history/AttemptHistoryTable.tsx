"use client";

import { DeferralReasonLabel } from "@/components/rank-runs/deferral-reason-copy";
import { ReadOnlyDataTable } from "@/components/ui/data-table/ReadOnlyDataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { providerLabel } from "@/lib/checks/provider-label";
import { useTranslations } from "next-intl";
import { AttemptHistoryDetails } from "./AttemptHistoryDetails";
import { HistoryTime } from "./HistoryTime";
import type { AttemptHistoryPage, KeywordHistoryPort } from "./history-contract";

export function AttemptHistoryTable({
  page,
  readDiagnostics,
  timeZone,
}: Readonly<{
  page: AttemptHistoryPage;
  readDiagnostics?: KeywordHistoryPort["readAttemptDiagnostics"];
  timeZone: string;
}>) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  return (
    <div className="max-h-[480px] overflow-auto">
      <ReadOnlyDataTable
        id="history-attempts"
        fillLastColumn
        label={t("attemptsTable")}
        emptyState={
          <EmptyState compact title={t("noAttempts")} description={t("noRecordsDescription")} />
        }
        headers={[
          { label: t("columns.recorded"), size: 176 },
          { label: t("columns.execution"), size: 124 },
          { label: t("columns.provider"), size: 120 },
          { label: t("columns.reportedAttempts"), help: t("attemptCountMeaning"), size: 124 },
          { label: t("detailToggle"), size: 110 },
        ]}
        rows={page.records.map((attempt) => {
          const execution = attempt.status;
          const knownExecution =
            execution === "failed" ||
            execution === "running" ||
            execution === "completed" ||
            execution === "deferred";
          const status = knownExecution ? t(`execution.${execution}`) : t("unknown");
          const provider = attempt.provider ? providerLabel(attempt.provider) : t("unknown");
          return {
            id: attempt.id,
            cells: [
              <HistoryTime key="saved" value={attempt.recordedAt} timeZone={timeZone} />,
              <div key="status">
                <div>{status}</div>
                {attempt.errorCode === "organic_depth_not_covered" ? (
                  <div className="text-fg-muted">{t("organicDepthNotCovered")}</div>
                ) : null}
                {attempt.deferredReason ? (
                  <DeferralReasonLabel reason={attempt.deferredReason} />
                ) : null}
              </div>,
              provider,
              attempt.reportedProviderAttemptCount,
              <AttemptHistoryDetails
                key={attempt.id}
                attempt={attempt}
                projectRef={page.projectId}
                provider={provider}
                readDiagnostics={readDiagnostics}
                status={status}
                timeZone={timeZone}
              />,
            ],
          };
        })}
      />
    </div>
  );
}
