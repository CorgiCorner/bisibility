"use client";

import type { AiSearchAlertEvidence } from "@/lib/alerts/ai-search-evidence";
import { aiSearchPageValueArgs } from "@/lib/alerts/ai-search-message-values";
import { formatAiSearchAlertPeriod } from "@/lib/alerts/ai-search-period-label";
import { useFormatter, useTranslations } from "next-intl";

export function NotificationAiSearchDetail({
  evidence,
}: Readonly<{ evidence: AiSearchAlertEvidence }>) {
  const format = useFormatter();
  const t = useTranslations("shell.notifications.aiSearch");
  const [first] = evidence.pages;
  const more = evidence.matchingItemCount - 1;
  return (
    <span className="grid gap-0.5 wrap-anywhere" data-ai-search-bell-item="">
      <span>
        {t("period", {
          previous: formatAiSearchAlertPeriod(format, evidence.previous),
          current: formatAiSearchAlertPeriod(format, evidence.current),
        })}
      </span>
      <span>{first.page}</span>
      <span className="tabular-nums">
        {t("counts", aiSearchPageValueArgs(evidence.metric, first, format.number))}
      </span>
      {more > 0 ? <span>{t("more", { count: more })}</span> : null}
    </span>
  );
}
