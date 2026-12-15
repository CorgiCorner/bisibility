"use client";

import {
  HERO_VALUE_CLASS,
  HealthScoreRing,
  PartialAuditBadge,
} from "@/components/projects/ProjectMetricVisuals";
import { useFormatter, useTranslations } from "next-intl";

export function SiteAuditHealthStrip({
  partial = false,
  summary,
}: Readonly<{
  partial?: boolean;
  summary: { pages: number; errors: number; warnings: number };
}>) {
  const t = useTranslations("projectSiteAudit.healthStrip");
  const format = useFormatter();
  const pages = Math.max(0, summary.pages);
  const errors = Math.max(0, summary.errors);
  const warnings = Math.max(0, summary.warnings);
  const healthScore =
    pages > 0
      ? Math.max(0, Math.min(100, Math.round(((pages - Math.min(pages, errors)) / pages) * 100)))
      : 0;

  return (
    <section
      aria-label={t("healthScore")}
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
    >
      <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        <div className="flex min-w-0 flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5">
          <span className="text-[11px] font-medium text-fg-muted">{t("healthScore")}</span>
          <div className="flex flex-wrap items-center gap-2.5">
            <HealthScoreRing partial={partial} score={healthScore} />
            <span className={HERO_VALUE_CLASS}>{format.number(healthScore)}</span>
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
