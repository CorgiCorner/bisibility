"use client";

import type { OverviewReportHistory } from "@/lib/queries/overview-report-history";
import { useTranslations } from "next-intl";
import { KpiCard } from "./KpiCard";
import type { OverviewKpi, OverviewView, TrendPoint } from "./types";

const SPARKLINE_BOUNDS: Partial<Record<OverviewKpi["id"], readonly [number, number]>> = {
  averagePosition: [1, 100],
  visibility: [0, 100],
};

export function OverviewKpiGrid({
  kpis,
  projectRef,
  visibilityCoverage,
  qualityReport,
  trend,
  reportHistory,
}: Readonly<{
  kpis: OverviewKpi[];
  projectRef: string;
  visibilityCoverage: OverviewView["visibilityCoverage"];
  qualityReport: OverviewView["qualityReport"];
  trend?: readonly TrendPoint[];
  reportHistory?: OverviewReportHistory | null;
}>) {
  const t = useTranslations("projectDashboard.dashboard");
  const averageSeries = (trend ?? [])
    .map((point) => point.value)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .map((value) => Math.max(1, 101 - value));
  const visibilitySeries = (reportHistory?.days ?? [])
    .map((day) => day.report.value)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const hasAnySparkline = averageSeries.length >= 2 || visibilitySeries.length >= 2;

  return (
    <section
      aria-label={t("kpisAriaLabel")}
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
    >
      <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard
            {...kpi}
            key={kpi.id}
            projectRef={projectRef}
            reserveSparklineSpace={hasAnySparkline}
            sparkline={
              kpi.id === "averagePosition"
                ? averageSeries
                : kpi.id === "visibility"
                  ? visibilitySeries
                  : undefined
            }
            sparklineBounds={SPARKLINE_BOUNDS[kpi.id]}
            sparklineTone={kpi.id === "visibility" ? "green" : "blue"}
            visibilityCoverage={visibilityCoverage}
            qualityReport={qualityReport}
          />
        ))}
      </div>
    </section>
  );
}
