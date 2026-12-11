"use client";

import {
  HERO_VALUE_CLASS,
  QUIET_VALUE_CLASS,
  TrackedDistributionBar,
} from "@/components/projects/ProjectMetricVisuals";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { useTranslations } from "next-intl";

const intFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export function RankTrackerSummaryStrip({
  tracked,
}: Readonly<{
  tracked: ProjectOverviewItem["tracked"];
}>) {
  const t = useTranslations("shell.projectsOverview");

  return (
    <section
      aria-label={t("tabs.rankTracker")}
      className="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-border bg-border sm:grid-cols-3"
      data-testid="rank-tracker-summary-strip"
    >
      <div className="flex flex-col justify-between gap-2 bg-bg-elev px-4 py-3">
        <span className="text-[11px] font-medium text-fg-muted">
          {t("columns.trackedKeywords")}
        </span>
        <div className="flex items-baseline gap-2">
          <span className={tracked.total > 0 ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
            {intFmt.format(tracked.total)}
          </span>
          {tracked.improved > 0 || tracked.declined > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums">
              {tracked.improved > 0 ? (
                <span className="rounded bg-green-text/10 px-1 py-0.5 leading-none text-green-text">
                  ▲{tracked.improved}
                </span>
              ) : null}
              {tracked.declined > 0 ? (
                <span className="rounded bg-red-text/10 px-1 py-0.5 leading-none text-red-text">
                  ▼{tracked.declined}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-2 bg-bg-elev px-4 py-3">
        <span className="text-[11px] font-medium text-fg-muted">{t("meta.avgPosition")}</span>
        <span className={tracked.avgPosition !== null ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
          {tracked.avgPosition !== null ? `#${tracked.avgPosition}` : "—"}
        </span>
      </div>

      <div className="flex flex-col justify-between gap-2 bg-bg-elev px-4 py-3">
        <span className="text-[11px] font-medium text-fg-muted">{t("tabs.rankTracker")}</span>
        <TrackedDistributionBar
          labels={{
            pos21Plus: t("meta.pos21Plus"),
            top10: t("meta.top10"),
            top20: t("meta.top20"),
            top3: t("meta.top3"),
          }}
          pos21Plus={tracked.pos21Plus}
          top11_20={tracked.top11_20}
          top3={tracked.top3}
          top4_10={tracked.top4_10}
        />
      </div>
    </section>
  );
}
