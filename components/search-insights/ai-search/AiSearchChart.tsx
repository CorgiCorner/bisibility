"use client";

import { TimeSeriesChart } from "@/components/charts/TimeSeriesChart";
import { Card } from "@/components/ui/Card";
import { ChartRegion } from "@/components/ui/ChartRegion";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { AiSearchDay } from "@/lib/search-insights/queries/ai-search-model";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

export type AiSearchChartProps = {
  context: string;
  points: readonly AiSearchDay[];
  projectId: string;
};

function tickIndexes(length: number) {
  return [...new Set([0, Math.floor((length - 1) / 2), length - 1])];
}

const SERIES = [
  { color: "var(--accent)", key: "clicks", label: "chartSeries" },
  { color: "var(--blue-text)", key: "impressions", label: "kpiImpressions" },
] as const;

export function AiSearchChart({ context, points, projectId }: AiSearchChartProps) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const [metric, setMetric] = useState<"both" | "clicks" | "impressions">("both");
  const empty = points.every((point) => !point.clicks && !point.impressions);
  const dateKeys = points.map((point) => point.dateKey);
  const series = SERIES.filter(({ key }) => metric === "both" || metric === key);
  return (
    <Card className="flex min-w-0 flex-col gap-3 px-5 py-4.5" size="md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <SectionTitle>{t("chartTitle")}</SectionTitle>
          <p className="m-0 break-words text-ui-caption text-fg-muted">{context}</p>
        </div>
        {empty ? null : (
          <div className="min-w-0 max-w-full overflow-x-auto">
            <SegmentedControl
              ariaLabel={t("chartTitle")}
              fitContent
              onChange={setMetric}
              options={[
                { label: t("chartBoth"), value: "both" },
                { label: t("colClicks"), value: "clicks" },
                { label: t("colImpressions"), value: "impressions" },
              ]}
              optionClassName="whitespace-nowrap"
              size="toolbar"
              value={metric}
            />
          </div>
        )}
      </div>
      {empty ? (
        <p className="m-0 px-1 py-8 text-center text-ui-body text-fg">{t("chartEmpty")}</p>
      ) : (
        <ChartRegion className="relative h-64" label={t("chartAria")}>
          <TimeSeriesChart
            dateKeys={dateKeys}
            height={256}
            labels={dateKeys}
            margin={{ top: 12, right: 16, bottom: 0, left: 8 }}
            markerProjectRef={projectId}
            min={0}
            series={series.map(({ color, key, label }) => ({
              axis: metric === "both" && key === "impressions" ? "secondary" : undefined,
              color,
              dots:
                points.length <= 31 || points.filter((point) => point[key] !== null).length === 1,
              formatValue: format.number,
              label: t(label),
              values: points.map((point) => point[key]),
            }))}
            xTickIndexes={tickIndexes(points.length)}
          />
        </ChartRegion>
      )}
      {!empty && series.length > 1 ? (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-ui-caption text-fg-muted">
          {series.map(({ color, key, label }) => (
            <li className="flex items-center gap-1.5" key={key}>
              <span
                aria-hidden
                className="inline-block h-0.5 w-3"
                style={{ backgroundColor: color }}
              />
              {t(label)}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
