"use client";

import type { PositionBucketId } from "@/lib/keywords/keyword-filter-model";
import type { PositionHistoryDayPoint } from "@/lib/queries/rank-tracker-position-history";
import { rankBucketCssVars } from "@/lib/theme/chart-colors";
import { cn } from "@/lib/ui/cn";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon as CaretUp } from "@phosphor-icons/react/dist/csr/CaretUp";
import { ChartLineIcon as ChartLine } from "@phosphor-icons/react/dist/csr/ChartLine";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const RANGES = [7, 30, 90] as const;
type HistoryRangeDays = (typeof RANGES)[number];
type HistoryBandFilterId = "top3" | "4-10" | "11-20" | "21-50" | "51-100";

const BANDS: {
  bucket: HistoryBandFilterId;
  color: string;
  key: Exclude<keyof PositionHistoryDayPoint, "date">;
  labelKey: "top3" | "top4_10" | "top11_20" | "top21_50" | "pos51Plus";
}[] = [
  { bucket: "top3", color: rankBucketCssVars[0], key: "top3", labelKey: "top3" },
  { bucket: "4-10", color: rankBucketCssVars[1], key: "top4_10", labelKey: "top4_10" },
  { bucket: "11-20", color: rankBucketCssVars[2], key: "top11_20", labelKey: "top11_20" },
  { bucket: "21-50", color: rankBucketCssVars[3], key: "top21_50", labelKey: "top21_50" },
  { bucket: "51-100", color: rankBucketCssVars[4], key: "pos51Plus", labelKey: "pos51Plus" },
];

function rankedDaysCount(series: readonly PositionHistoryDayPoint[]) {
  return series.filter(
    (point) => point.top3 + point.top4_10 + point.top11_20 + point.top21_50 + point.pos51Plus > 0,
  ).length;
}

function shortDayLabel(isoDate: string) {
  return isoDate.slice(5);
}

export function RankTrackerPositionHistory({
  activePositions = [],
  onTogglePositionBucket,
  series,
}: Readonly<{
  activePositions?: readonly PositionBucketId[];
  onTogglePositionBucket?: (bucket: HistoryBandFilterId) => void;
  series: readonly PositionHistoryDayPoint[];
}>) {
  const t = useTranslations("projectRankTracker.list.positionHistory");
  const hasRankedDays = rankedDaysCount(series) > 0;
  const [expanded, setExpanded] = useState(() => rankedDaysCount(series) >= 2);
  const [range, setRange] = useState<HistoryRangeDays>(30);
  const sliced = series.slice(-range);

  return (
    <section
      aria-label={t("title")}
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      data-testid="rank-tracker-position-history"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-[13px] font-semibold text-fg hover:text-accent-text"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          <ChartLine aria-hidden className="text-fg-muted" size={15} weight="regular" />
          <span>{t("title")}</span>
          {expanded ? (
            <CaretUp aria-hidden size={13} weight="regular" />
          ) : (
            <CaretDown aria-hidden size={13} weight="regular" />
          )}
        </button>
        {expanded ? (
          <fieldset
            aria-label={t("rangeAriaLabel")}
            className="m-0 flex flex-wrap items-center gap-1 border-0 p-0"
          >
            {RANGES.map((days) => (
              <button
                aria-pressed={range === days}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors",
                  range === days
                    ? "border-border-control bg-bg-subtle text-fg"
                    : "border-transparent bg-transparent text-fg-muted hover:text-fg",
                )}
                key={days}
                onClick={() => setRange(days)}
                type="button"
              >
                {t(`ranges.${days}`)}
              </button>
            ))}
          </fieldset>
        ) : null}
      </div>

      {expanded ? (
        <div className="border-t border-border px-4 py-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-fg-muted">{t("subtitle")}</span>
            <fieldset
              aria-label={t("legendAriaLabel")}
              className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0"
            >
              {BANDS.map((band) => {
                const active = activePositions.includes(band.bucket);
                const label = t(`bands.${band.labelKey}`);
                return onTogglePositionBucket ? (
                  <button
                    aria-pressed={active}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      active
                        ? "border-border-control bg-bg-subtle text-fg"
                        : "border-border bg-transparent text-fg-muted hover:text-fg",
                    )}
                    key={band.bucket}
                    onClick={() => onTogglePositionBucket(band.bucket)}
                    type="button"
                  >
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ background: band.color }}
                    />
                    {label}
                  </button>
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] text-fg-muted"
                    key={band.bucket}
                  >
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ background: band.color }}
                    />
                    {label}
                  </span>
                );
              })}
            </fieldset>
          </div>

          {hasRankedDays ? (
            <div className="h-[190px] w-full min-w-0">
              <ResponsiveContainer height="100%" minWidth={0} width="100%">
                <AreaChart data={sliced} margin={{ bottom: 0, left: -20, right: 6, top: 6 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    axisLine={false}
                    dataKey="date"
                    fontSize={10}
                    minTickGap={24}
                    stroke="var(--fg-muted)"
                    tickFormatter={shortDayLabel}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    fontSize={10}
                    stroke="var(--fg-muted)"
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-elev)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  {[...BANDS].reverse().map((band) => (
                    <Area
                      dataKey={band.key}
                      fill={band.color}
                      fillOpacity={0.35}
                      isAnimationActive={false}
                      key={band.key}
                      name={t(`bands.${band.labelKey}`)}
                      stackId="positions"
                      stroke={band.color}
                      strokeWidth={1.5}
                      type="monotone"
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="m-0 py-6 text-center text-[12.5px] text-fg-muted">{t("empty")}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
