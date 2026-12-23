"use client";

import {
  DeltaBadge,
  HERO_VALUE_CLASS,
  HealthScoreRing,
  MetricCell,
  MetricTrendCell,
  PartialAuditBadge,
  PositionDeltaBadge,
  QUIET_VALUE_CLASS,
  TrackedDistributionBar,
  type TrendCellProps,
} from "@/components/projects/ProjectMetricVisuals";
import { Button } from "@/components/ui/Button";
import { gscInstallUrl } from "@/lib/providers/analytics/gsc-install-url";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import { appPath } from "@/lib/routing/app-path";
import { useTranslations } from "next-intl";

// Domain Rating is a 0-100 score: the sparkline scales against that range, not the data.
const DOMAIN_RATING_BOUNDS = [0, 100] as const;
const intFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
  notation: "compact",
});

function formatMetric(value: number | null): string {
  if (value === null) return "—";
  return Math.abs(value) >= 1000 ? compactFmt.format(value) : intFmt.format(value);
}

function distributionLabels(t: ReturnType<typeof useTranslations>) {
  return {
    pos21Plus: t("meta.pos21Plus"),
    top10: t("meta.top10"),
    top20: t("meta.top20"),
    top3: t("meta.top3"),
  };
}
export function OverviewColumns({ project }: Readonly<{ project: ProjectOverviewItem }>) {
  const t = useTranslations("shell.projectsOverview");
  const auditHref = appPath(project.publicId, "site-audit");
  const backlinksHref = appPath(project.publicId, "backlinks");
  const domainRatingHref = project.isSample
    ? backlinksHref
    : `${appPath(project.publicId, "dashboard")}#domain-rating`;
  const overviewHref = appPath(project.publicId, "domain-overview");
  const trackerHref = appPath(project.publicId, "rank-tracker");

  const drDelta =
    project.drSeries.length >= 2
      ? project.drSeries[project.drSeries.length - 1] - project.drSeries[0]
      : null;

  return (
    <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3 lg:grid-cols-6">
      <MetricCell href={auditHref} label={t("columns.healthScore")}>
        {project.siteAudit ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <HealthScoreRing
                partial={project.siteAudit.partial}
                score={project.siteAudit.healthScore}
              />
              <span className={HERO_VALUE_CLASS}>{project.siteAudit.healthScore}</span>
              {project.siteAudit.partial ? (
                <PartialAuditBadge label={t("meta.partialBadge")} />
              ) : null}
            </div>
            <span className="truncate text-[11px] text-fg-muted">
              {t("meta.crawled", { count: project.siteAudit.pages })} ·{" "}
              {t("meta.errors", { count: project.siteAudit.errors })}
            </span>
          </>
        ) : (
          <>
            <span className={QUIET_VALUE_CLASS}>—</span>
            <span className="text-[11px] font-medium text-accent-text">
              {t("actions.runAudit")}
            </span>
          </>
        )}
      </MetricCell>

      <MetricTrendCell
        badge={<DeltaBadge format={formatMetric} value={drDelta} />}
        bounds={DOMAIN_RATING_BOUNDS}
        hasValue={project.domainRating !== null}
        href={domainRatingHref}
        label={t("columns.domainRating")}
        series={project.drSeries}
        tone="purple"
        value={project.domainRating !== null ? project.domainRating : "—"}
      />

      <MetricTrendCell
        badge={
          project.backlinks ? (
            <DeltaBadge format={formatMetric} value={project.backlinks.referringDomainsDelta} />
          ) : null
        }
        hasValue={Boolean(project.backlinks)}
        href={backlinksHref}
        label={t("columns.referringDomains")}
        series={project.backlinks?.series ?? []}
        tone="blue"
        value={project.backlinks ? formatMetric(project.backlinks.referringDomains) : "—"}
      />

      <MetricTrendCell
        badge={
          project.domainOverview ? (
            <DeltaBadge format={formatMetric} value={project.domainOverview.organicTrafficDelta} />
          ) : null
        }
        hasValue={Boolean(project.domainOverview)}
        href={overviewHref}
        label={t("columns.organicTraffic")}
        series={project.domainOverview?.trafficSeries ?? []}
        tone="green"
        value={project.domainOverview ? formatMetric(project.domainOverview.organicTraffic) : "—"}
      />

      <MetricTrendCell
        badge={
          project.domainOverview ? (
            <DeltaBadge format={formatMetric} value={project.domainOverview.organicKeywordsDelta} />
          ) : null
        }
        hasValue={Boolean(project.domainOverview)}
        href={overviewHref}
        label={t("columns.organicKeywords")}
        series={project.domainOverview?.keywordsSeries ?? []}
        tone="accent"
        value={project.domainOverview ? formatMetric(project.domainOverview.organicKeywords) : "—"}
      />

      <MetricCell href={trackerHref} label={t("columns.trackedKeywords")}>
        <div className="flex items-baseline gap-2">
          <span className={project.tracked.total > 0 ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
            {intFmt.format(project.tracked.total)}
          </span>
          {project.tracked.improved > 0 || project.tracked.declined > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums">
              {project.tracked.improved > 0 ? (
                <span className="rounded bg-green-text/10 px-1 py-0.5 leading-none text-green-text">
                  ▲{project.tracked.improved}
                </span>
              ) : null}
              {project.tracked.declined > 0 ? (
                <span className="rounded bg-red-text/10 px-1 py-0.5 leading-none text-red-text">
                  ▼{project.tracked.declined}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        {project.tracked.total > 0 ? (
          <TrackedDistributionBar
            labels={distributionLabels(t)}
            pos21Plus={project.tracked.pos21Plus}
            top11_20={project.tracked.top11_20}
            top3={project.tracked.top3}
            top4_10={project.tracked.top4_10}
            total={project.tracked.total}
          />
        ) : (
          <span className="text-[11px] font-medium text-accent-text">
            {t("actions.addKeywords")}
          </span>
        )}
      </MetricCell>
    </div>
  );
}

export function RankTrackerPanel({ project }: Readonly<{ project: ProjectOverviewItem }>) {
  const t = useTranslations("shell.projectsOverview");
  const { tracked } = project;
  const trackerHref = appPath(project.publicId, "rank-tracker");

  return (
    <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-3">
      <MetricCell compact href={trackerHref} label={t("columns.trackedKeywords")}>
        <div className="flex items-baseline gap-2">
          <span className={HERO_VALUE_CLASS}>{intFmt.format(tracked.total)}</span>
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
      </MetricCell>

      <MetricCell compact href={trackerHref} label={t("meta.avgPosition")}>
        <span className={tracked.avgPosition !== null ? HERO_VALUE_CLASS : QUIET_VALUE_CLASS}>
          {tracked.avgPosition !== null ? `#${tracked.avgPosition}` : "—"}
        </span>
      </MetricCell>

      <MetricCell compact href={trackerHref} label={t("tabs.rankTracker")}>
        <TrackedDistributionBar
          labels={distributionLabels(t)}
          pos21Plus={tracked.pos21Plus}
          top11_20={tracked.top11_20}
          top3={tracked.top3}
          top4_10={tracked.top4_10}
          total={tracked.total}
        />
      </MetricCell>
    </div>
  );
}

const formatCtrDelta = (n: number | null) => `${(n ?? 0).toFixed(1)}pp`;
export function SearchConsolePanel({ project }: Readonly<{ project: ProjectOverviewItem }>) {
  const t = useTranslations("shell.projectsOverview");
  const { gsc } = project;
  if (!gsc.connected && gsc.clicks === null) {
    const returnTo = appPath(project.publicId, "search-console");
    const href = project.domainVerified ? returnTo : gscInstallUrl(project.publicId, returnTo);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <p className="m-0 text-xs text-fg-muted">{t("gscPrompt")}</p>
        <Button href={href} size="sm" variant="secondary">
          {t("actions.connectGsc")}
        </Button>
      </div>
    );
  }
  const searchConsoleHref = appPath(project.publicId, "search-console");
  const cells: Array<Omit<TrendCellProps, "compact" | "href"> & { key: string }> = [
    {
      key: "clicks",
      label: t("meta.clicks"),
      value: formatMetric(gsc.clicks),
      hasValue: gsc.clicks !== null,
      badge: <DeltaBadge format={formatMetric} value={gsc.clicksDelta} />,
      series: gsc.clicksSeries,
      tone: "blue",
    },
    {
      key: "impressions",
      label: t("meta.impressions"),
      value: formatMetric(gsc.impressions),
      hasValue: gsc.impressions !== null,
      badge: <DeltaBadge format={formatMetric} value={gsc.impressionsDelta} />,
      series: gsc.impressionsSeries,
      tone: "purple",
    },
    {
      key: "ctr",
      label: t("meta.ctr"),
      value: gsc.ctr !== null ? `${gsc.ctr}%` : "—",
      hasValue: gsc.ctr !== null,
      badge: <DeltaBadge format={formatCtrDelta} value={gsc.ctrDelta} />,
      series: gsc.ctrSeries,
      tone: "green",
    },
    {
      key: "avgPosition",
      label: t("meta.avgPosition"),
      value: gsc.avgPosition !== null ? `#${gsc.avgPosition}` : "—",
      hasValue: gsc.avgPosition !== null,
      badge: <PositionDeltaBadge value={gsc.positionDelta} />,
      series: gsc.positionSeries.map((p) => -p),
      tone: "accent",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
      {cells.map(({ key, ...cell }) => (
        <MetricTrendCell compact href={searchConsoleHref} key={key} {...cell} />
      ))}
    </div>
  );
}
