"use client";

import { Sparkline } from "@/components/charts/Sparkline";
import { Card } from "@/components/ui/Card";
import type { AiSearchPageSummary } from "@/lib/search-insights/queries/ai-search-model";
import { useFormatter, useTranslations } from "next-intl";

export function AiSearchDrawerTile({ summary }: Readonly<{ summary: AiSearchPageSummary }>) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const percent = (value: number) =>
    format.number(value, { maximumFractionDigits: 2, minimumFractionDigits: 2, style: "percent" });
  const title = t("drawerTitle");
  const trend = t("drawerTrend");
  const metrics = [
    { label: t("kpiClicks"), value: format.number(summary.clicks) },
    { label: t("kpiImpressions"), value: format.number(summary.impressions) },
    { label: t("kpiCtr"), value: summary.ctr === null ? t("deltaNoData") : percent(summary.ctr) },
  ];
  return (
    <Card
      aria-label={title}
      className="mt-4 flex min-w-0 flex-col gap-2.5 bg-bg-sunken p-3"
      data-ai-search-drawer=""
      size="md"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h3 className="m-0 text-ui-body font-semibold">{title}</h3>
        {summary.shareOfWebClicks !== null ? (
          <span className="text-ui-caption text-fg-muted">
            {t("drawerShare", { value: percent(summary.shareOfWebClicks) })}
          </span>
        ) : null}
      </div>
      <dl className="m-0 grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
        {metrics.map(({ label, value }) => (
          <div className="min-w-0 rounded-control bg-bg-elev px-2 py-1.5" key={label}>
            <dt className="break-words text-ui-caption text-fg-muted">{label}</dt>
            <dd className="m-0 break-words font-sans tabular-nums text-ui-body font-semibold">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {summary.recentClicks.some((clicks) => clicks !== null) ? (
        <div>
          <p className="m-0 text-ui-caption text-fg-muted">{trend}</p>
          <Sparkline
            ariaLabel={trend}
            data={summary.recentClicks}
            height={38}
            responsive
            valueFormatter={(value) => (value === null ? t("deltaNoData") : format.number(value))}
          />
        </div>
      ) : null}
      <p className="m-0 text-ui-caption text-fg-muted">
        {t("drawerDays", { count: summary.days })}
      </p>
      <p className="m-0 text-ui-caption text-fg-muted">{t("drawerSourceNote")}</p>
    </Card>
  );
}
