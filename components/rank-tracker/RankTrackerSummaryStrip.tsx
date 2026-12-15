"use client";

import {
  HERO_VALUE_CLASS,
  QUIET_VALUE_CLASS,
  TrackedDistributionBar,
} from "@/components/projects/ProjectMetricVisuals";
import type { ChangeFilter } from "@/lib/keywords/keyword-filter-model";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { cn } from "@/lib/ui/cn";
import { useTranslations } from "next-intl";

const intFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export function RankTrackerSummaryStrip({
  activeChange = "any",
  filtered = false,
  onToggleChange,
  tracked,
}: Readonly<{
  activeChange?: ChangeFilter;
  filtered?: boolean;
  onToggleChange?: (change: "up" | "down") => void;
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
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-fg-muted">
            {t("columns.trackedKeywords")}
          </span>
          {filtered ? (
            <span className="rounded bg-bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
              {t("meta.filtered")}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-baseline gap-2">
          <span className={tracked.total > 0 ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
            {intFmt.format(tracked.total)}
          </span>
          {onToggleChange ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums">
              <button
                aria-label={t("meta.filterImproved", { count: tracked.improved })}
                aria-pressed={activeChange === "up"}
                className={cn(
                  "cursor-pointer rounded border px-1.5 py-0.5 leading-none text-green-text transition-colors",
                  activeChange === "up"
                    ? "border-green-text/60 bg-green-text/20 font-semibold"
                    : "border-transparent bg-green-text/10 hover:border-green-text/30",
                )}
                onClick={() => onToggleChange("up")}
                type="button"
              >
                ▲{tracked.improved}
              </button>
              <button
                aria-label={t("meta.filterDeclined", { count: tracked.declined })}
                aria-pressed={activeChange === "down"}
                className={cn(
                  "cursor-pointer rounded border px-1.5 py-0.5 leading-none text-red-text transition-colors",
                  activeChange === "down"
                    ? "border-red-text/60 bg-red-text/20 font-semibold"
                    : "border-transparent bg-red-text/10 hover:border-red-text/30",
                )}
                onClick={() => onToggleChange("down")}
                type="button"
              >
                ▼{tracked.declined}
              </button>
            </span>
          ) : tracked.improved > 0 || tracked.declined > 0 ? (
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
        <div className="flex flex-wrap items-baseline gap-2">
          <span className={tracked.avgPosition !== null ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
            {tracked.avgPosition !== null ? `#${tracked.avgPosition}` : "-"}
          </span>
          {tracked.avgPosition !== null && tracked.checked < tracked.total ? (
            <span className="text-[11px] text-fg-muted tabular-nums">
              {t("meta.checkedOfTotal", { checked: tracked.checked, total: tracked.total })}
            </span>
          ) : null}
        </div>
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
          total={tracked.total}
        />
      </div>
    </section>
  );
}
