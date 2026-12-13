"use client";

import { resolveTimeSeriesAxis } from "@/lib/charts/time-series-axis";
import { YAxis } from "recharts";
import type { TimeSeries } from "./TimeSeriesChart";

export const timeSeriesTickStyle = {
  fill: "var(--fg-muted)",
  fontFamily: "var(--font-sans), system-ui, sans-serif",
  fontSize: 11,
  style: { fontVariantNumeric: "tabular-nums" },
};

export function TimeSeriesSecondaryAxis({
  labelCount,
  locale,
  series,
  showYAxis,
  yWidth,
}: Readonly<{
  labelCount: number;
  locale: string;
  series: readonly TimeSeries[];
  showYAxis: boolean;
  yWidth: number;
}>) {
  const axis = resolveTimeSeriesAxis({ labelCount, locale, min: 0, series, yWidth });
  return (
    <YAxis
      yAxisId="secondary"
      orientation="right"
      domain={[0, "auto"]}
      hide={!showYAxis}
      width={showYAxis ? axis.yAxisWidth : 0}
      axisLine={false}
      tickLine={false}
      tickCount={5}
      tickMargin={10}
      tick={{ ...timeSeriesTickStyle, fill: series[0]?.color }}
      tickFormatter={axis.formatTick}
      allowDecimals={false}
    />
  );
}
