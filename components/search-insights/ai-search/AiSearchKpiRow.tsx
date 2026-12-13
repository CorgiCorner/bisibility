"use client";

import { StatTile, type StatTileDirection } from "@/components/ui/StatTile";
import { type AiSearchTotals, percentChange } from "@/lib/search-insights/queries/ai-search-model";
import { useFormatter, useTranslations } from "next-intl";

type Format = ReturnType<typeof useFormatter>;
type Translate = ReturnType<typeof useTranslations<"projectSearchInsights.aiSearch">>;

export type AiSearchKpiRowProps = {
  previous: AiSearchTotals | null;
  /** Null when the surface is not Web or no overlapping web day is stored. */
  share: number | null;
  shareImpressions: number | null;
  totals: AiSearchTotals;
};

function percent(format: Format, value: number) {
  return format.number(value, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
    style: "percent",
  });
}

function direction(value: number | null): StatTileDirection {
  if (value === null || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

function countDelta(t: Translate, format: Format, current: number, previous: number | null) {
  if (previous === null) return { direction: "flat" as const, label: t("deltaNoData") };
  if (previous === 0) {
    return { direction: current > 0 ? ("up" as const) : ("flat" as const), label: t("deltaNew") };
  }
  const change = percentChange(current, previous);
  return {
    direction: direction(change),
    label: format.number(change ?? 0, {
      maximumFractionDigits: 1,
      minimumFractionDigits: 1,
      signDisplay: "always",
      style: "percent",
    }),
  };
}

function ctrDelta(t: Translate, format: Format, current: number | null, previous: number | null) {
  if (current === null || previous === null) {
    return { direction: "flat" as const, label: t("deltaNoData") };
  }
  const points = (current - previous) * 100;
  return {
    direction: direction(points),
    label: t("deltaPoints", {
      value: format.number(points, {
        maximumFractionDigits: 2,
        minimumFractionDigits: 2,
        signDisplay: "always",
      }),
    }),
  };
}

export function AiSearchKpiRow({ previous, share, shareImpressions, totals }: AiSearchKpiRowProps) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const count = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  const previousCaption = (value: string | null) =>
    value === null ? t("kpiNoPrevious") : t("kpiPrevious", { value });
  const hasShare = share !== null || shareImpressions !== null;
  return (
    <div
      className={
        hasShare
          ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          : "grid grid-cols-1 gap-3 sm:grid-cols-3"
      }
      data-ai-search-kpis=""
    >
      <StatTile
        caption={previousCaption(previous ? count(previous.clicks) : null)}
        delta={countDelta(t, format, totals.clicks, previous?.clicks ?? null)}
        label={t("kpiClicks")}
        value={count(totals.clicks)}
      />
      <StatTile
        caption={previousCaption(previous ? count(previous.impressions) : null)}
        delta={countDelta(t, format, totals.impressions, previous?.impressions ?? null)}
        label={t("kpiImpressions")}
        value={count(totals.impressions)}
      />
      <StatTile
        caption={previousCaption(previous?.ctr != null ? percent(format, previous.ctr) : null)}
        delta={ctrDelta(t, format, totals.ctr, previous?.ctr ?? null)}
        label={t("kpiCtr")}
        value={totals.ctr === null ? t("deltaNoData") : percent(format, totals.ctr)}
      />
      {hasShare ? (
        <StatTile
          caption={
            <>
              {t("shareCaption")}
              {shareImpressions === null ? null : (
                <span className="mt-1 block">
                  {t("shareImpressions", { value: percent(format, shareImpressions) })}
                </span>
              )}
            </>
          }
          empty={share === null}
          label={t("kpiShare")}
          value={share === null ? t("deltaNoData") : percent(format, share)}
        />
      ) : null}
    </div>
  );
}
