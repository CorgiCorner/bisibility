"use client";

import { Card } from "@/components/ui/Card";
import { StatTile } from "@/components/ui/StatTile";
import { dateFromKey } from "@/lib/search-insights/dates";
import type { AiSearchSummary } from "@/lib/search-insights/queries/ai-search-summary-model";
import { useFormatter, useTranslations } from "next-intl";

export function ChallengeReportAiSearch({ summary }: Readonly<{ summary: AiSearchSummary }>) {
  const format = useFormatter();
  const t = useTranslations("shared.aiSearch");
  return (
    <Card>
      <section className="grid gap-2">
        <h2 className="m-0 text-ui-section">{t("title")}</h2>
        <p className="m-0 text-ui-caption text-fg-muted">
          {format.dateTimeRange(
            dateFromKey(summary.window.start),
            dateFromKey(summary.window.end),
            {
              dateStyle: "medium",
              timeZone: "UTC",
            },
          )}
          {" · "}
          {t("subset")}
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile density="compact" label={t("clicks")} value={format.number(summary.clicks)} />
          <StatTile
            density="compact"
            label={t("impressions")}
            value={format.number(summary.impressions)}
          />
          <StatTile
            density="compact"
            label={t("ctr")}
            value={
              summary.ctr == null
                ? t("noData")
                : format.number(summary.ctr, { style: "percent", maximumFractionDigits: 2 })
            }
          />
          <StatTile
            density="compact"
            label={t("share")}
            value={
              summary.shareOfWebClicks == null
                ? t("noData")
                : format.number(summary.shareOfWebClicks, {
                    style: "percent",
                    maximumFractionDigits: 1,
                  })
            }
          />
        </div>
        {summary.topPages.length ? (
          <>
            <h3 className="m-0 text-ui-caption font-semibold">{t("topPages")}</h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-ui-caption">
              {summary.topPages.map(({ page, clicks }, index) => (
                <li className="flex items-start justify-between gap-2" key={`${page}-${index}`}>
                  <span className="min-w-0 wrap-anywhere">{page}</span>
                  <span className="shrink-0 tabular-nums">{format.number(clicks)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </Card>
  );
}
