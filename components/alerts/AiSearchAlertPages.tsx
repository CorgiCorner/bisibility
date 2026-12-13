"use client";

import {
  AI_SEARCH_ALERT_PREVIEW_PAGES,
  type AiSearchAlertEvidence,
} from "@/lib/alerts/ai-search-evidence";
import { aiSearchPageValueArgs } from "@/lib/alerts/ai-search-message-values";
import { formatAiSearchAlertPeriod } from "@/lib/alerts/ai-search-period-label";
import type { KeyedAlertSubject } from "@/lib/alerts/alert-subject";
import { SEARCH_INSIGHTS_AI_SEARCH_TYPES } from "@/lib/search-insights/constants";
import { useFormatter, useTranslations } from "next-intl";

export function AiSearchAlertPages({
  evidence,
  subject,
}: Readonly<{ evidence: AiSearchAlertEvidence; subject: KeyedAlertSubject }>) {
  const format = useFormatter();
  const t = useTranslations("projectAlerts.feed.aiSearch");
  const surfaceLabel = isAiSearchSurface(subject.scope)
    ? t(`surface.${subject.scope}`)
    : subject.scope;
  const pages = evidence.pages.slice(0, AI_SEARCH_ALERT_PREVIEW_PAGES);
  const remaining = evidence.matchingItemCount - pages.length;
  return (
    <div className="mt-1.5 min-w-0 text-xs" data-ai-search-alert-pages="">
      <p className="m-0 wrap-anywhere text-fg-muted">
        {subject.key} · {surfaceLabel}
      </p>
      <p className="mt-1 text-fg-muted">
        {t("period", {
          previous: formatAiSearchAlertPeriod(format, evidence.previous),
          current: formatAiSearchAlertPeriod(format, evidence.current),
        })}
      </p>
      <ul className="m-0 mt-2 grid list-none gap-1.5 p-0">
        {pages.map((page) => (
          <li className="grid min-w-0 gap-0.5" key={page.page}>
            <span className="min-w-0 wrap-anywhere font-semibold">{page.page}</span>
            <span className="tabular-nums text-fg-muted">
              {t("counts", aiSearchPageValueArgs(evidence.metric, page, format.number))}
            </span>
          </li>
        ))}
      </ul>
      {remaining > 0 ? (
        <p className="mt-1 text-fg-muted">{t("more", { count: remaining })}</p>
      ) : null}
    </div>
  );
}

function isAiSearchSurface(
  scope: string,
): scope is (typeof SEARCH_INSIGHTS_AI_SEARCH_TYPES)[number] {
  return SEARCH_INSIGHTS_AI_SEARCH_TYPES.some((type) => type === scope);
}
