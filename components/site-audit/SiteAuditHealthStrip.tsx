"use client";

import {
  HERO_VALUE_CLASS,
  HealthScoreRing,
  PartialAuditBadge,
} from "@/components/projects/ProjectMetricVisuals";
import { useFormatter, useTranslations } from "next-intl";
import { type HealthTrendPoint, SiteAuditHealthTrend } from "./SiteAuditHealthTrend";

export function SiteAuditHealthStrip({
  healthScoreDelta,
  healthTrend,
  partial = false,
  summary,
}: Readonly<{
  healthScoreDelta?: number | null;
  healthTrend?: readonly HealthTrendPoint[];
  partial?: boolean;
  summary: { pages: number; errors: number; warnings: number; healthScore?: number };
}>) {
  const t = useTranslations("projectSiteAudit.healthStrip");
  const format = useFormatter();
  const pages = Math.max(0, summary.pages);
  const errors = Math.max(0, summary.errors);
  const warnings = Math.max(0, summary.warnings);
  const healthScore =
    summary.healthScore ??
    (pages > 0
      ? Math.max(0, Math.min(100, Math.round(((pages - Math.min(pages, errors)) / pages) * 100)))
      : 0);

  return (
    <section
      aria-label={t("healthScore")}
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
    >
      <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-fg-muted">{t("healthScore")}</span>
            <SiteAuditHealthTrend points={healthTrend} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <HealthScoreRing partial={partial} score={healthScore} />
            <span className={HERO_VALUE_CLASS}>{format.number(healthScore)}</span>
            {healthScoreDelta !== undefined &&
            healthScoreDelta !== null &&
            healthScoreDelta !== 0 ? (
              <span
                className={`font-sans text-[12px] font-semibold tabular-nums ${
                  healthScoreDelta > 0 ? "text-green-text" : "text-red-text"
                }`}
              >
                {healthScoreDelta > 0 ? `+${healthScoreDelta}` : healthScoreDelta}
              </span>
            ) : null}
            {partial ? <PartialAuditBadge label={t("partial")} /> : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
          <span className="text-[11px] font-medium text-fg-muted">{t("crawledPages")}</span>
          <span className={HERO_VALUE_CLASS}>{format.number(pages)}</span>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
          <span className="text-[11px] font-medium text-fg-muted">{t("errors")}</span>
          <span
            className={`text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${
              errors > 0 ? "text-red-text" : "text-green-text"
            }`}
          >
            {format.number(errors)}
          </span>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
          <span className="text-[11px] font-medium text-fg-muted">{t("warnings")}</span>
          <span
            className={`text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${
              warnings > 0 ? "text-yellow-text" : "text-fg-muted"
            }`}
          >
            {format.number(warnings)}
          </span>
        </div>
      </div>
    </section>
  );
}
