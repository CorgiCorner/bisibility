import { InfoTooltip } from "@/components/ui/InfoTooltip";
import type { DateFormat } from "@/lib/dates/format";
import type { DomainRankMetrics } from "@/lib/providers/types";
import { cn } from "@/lib/ui/cn";
import { useLocale, useTranslations } from "next-intl";
import {
  domainOverviewKpis,
  emptyDomainOverviewKpis,
  sourceDateLabel,
} from "./domain-overview-metrics";

const deltaPillTone = {
  negative: "bg-red-text/10 text-red-text",
  neutral: "text-fg-muted",
  positive: "bg-green-text/10 text-green-text",
} as const;

export function DomainOverviewKpiRow({
  dateFormat,
  metrics,
  previous,
  previousSourceSnapshotAt,
  sourceSnapshotAt,
}: Readonly<{
  dateFormat: DateFormat;
  metrics: DomainRankMetrics | null;
  previous: DomainRankMetrics | null;
  previousSourceSnapshotAt: string | null;
  sourceSnapshotAt: string | null;
}>) {
  const locale = useLocale();
  const t = useTranslations("projectDomainOverview.workspace.ui");
  const definition = metrics
    ? previousSourceSnapshotAt
      ? t("kpiCompared", {
          current: sourceDateLabel(sourceSnapshotAt, dateFormat, t),
          previous: sourceDateLabel(previousSourceSnapshotAt, dateFormat, t),
        })
      : t("kpiNoPrevious", { current: sourceDateLabel(sourceSnapshotAt, dateFormat, t) })
    : t("kpiUnavailable");
  const kpis = metrics
    ? domainOverviewKpis(metrics, previous, locale, t)
    : emptyDomainOverviewKpis(t);

  return (
    <div className="overflow-hidden rounded-card border border-border bg-bg-elev">
      <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi, index) => (
          <div
            className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5"
            key={kpi.label}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
              {metrics ? (
                <a
                  className="truncate text-inherit no-underline hover:text-accent-text hover:underline"
                  href={
                    index === 0 || index === 3
                      ? "#domain-overview-pages"
                      : "#domain-overview-keywords"
                  }
                >
                  {kpi.label}
                </a>
              ) : (
                <span className="truncate">{kpi.label}</span>
              )}
              <InfoTooltip text={definition} />
            </div>
            <div className="flex flex-wrap items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={cn(
                  "text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
                  metrics ? "bv-countup" : null,
                  kpi.value === "-" ? "text-fg-muted/60" : "text-fg",
                )}
              >
                {kpi.value}
              </span>
              {kpi.delta ? (
                <span
                  className={cn(
                    "inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums",
                    deltaPillTone[kpi.deltaTone],
                  )}
                >
                  {kpi.delta}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
