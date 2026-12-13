import type { DashboardCompositorProps } from "@/components/dashboard-layout/DashboardCompositor";
import { PersonalDashboardSurface } from "@/components/dashboard-layout/PersonalDashboardSurface";
import { LocalReportCard } from "@/components/dashboard-local/LocalReportCard";
import { LocalSubjectControl } from "@/components/dashboard-local/LocalSubjectControl";
import { localReportSummary } from "@/components/dashboard-local/report-summary";
import { DomainRatingSection } from "@/components/domain-rating/DomainRatingSection";
import { ViewAllKeywordsButton } from "@/components/overview/OverviewNoDataBottom";
import { HashScrollAnchor } from "@/components/ui/HashScrollAnchor";
import type { OverviewCompetitorComparison } from "@/lib/competitors/overview-comparison";
import type { DashboardAccess, DashboardLayout, ProjectionId } from "@/lib/dashboard-layout/types";
import type { LocalDashboardContext, LocalReport } from "@/lib/dashboard-local/model";
import type { DashboardSurfacePreference } from "@/lib/project-surface-preferences/dashboard-model";
import type { CheckHealth } from "@/lib/queries/check-health";
import { overviewComparisonDays } from "@/lib/queries/overview-filters";
import type { ProjectOverviewItem } from "@/lib/queries/projects-overview";
import type { AiSearchDashboardModel } from "@/lib/search-insights/queries/ai-search-summary-model";
import { getTranslations } from "next-intl/server";
import { type ReactNode, Suspense } from "react";
import { AiSearchDashboardCard } from "./AiSearchDashboardCard";
import { ByMarketRollup } from "./ByMarketRollup";
import { DataSourcePanel } from "./DataSourcePanel";
import { HighlightLists } from "./HighlightLists";
import { OrganicConversionsCard } from "./OrganicConversionsCard";
import { OverviewCompetitorsCard } from "./OverviewCompetitorsCard";
import { OverviewContributorsCard } from "./OverviewContributorsCard";
import { OverviewCoverageSummary } from "./OverviewCoverageSummary";
import { OverviewHealthBanners } from "./OverviewHealthBanners";
import { OverviewKpiGrid } from "./OverviewKpiGrid";
import { OverviewReportHistoryCard } from "./OverviewReportHistoryCard";
import { OverviewSetupNotice } from "./OverviewSetupNotice";
import { OverviewToolbar } from "./OverviewToolbar";
import { PositionDistributionCard } from "./PositionDistributionCard";
import { PositionTrendCard } from "./PositionTrendCard";
import { ProjectDashboardPulse } from "./ProjectDashboardPulse";
import { SeoCostCard } from "./SeoCostCard";
import type { OverviewView } from "./types";

export async function OverviewPersonalDashboard({
  overview,
  aiSearch = null,
  checkHealth,
  competitors,
  canCreateKeyword,
  canManageProviders = true,
  canRunChecks = true,
  freeCheckBanner,
  isCloud = false,
  personal,
  projectSnapshot = null,
  loadedProjections,
  localReport,
  failedProjections = [],
}: {
  overview: OverviewView;
  aiSearch?: AiSearchDashboardModel | null;
  checkHealth: CheckHealth | null;
  failedProjections?: readonly ProjectionId[];
  competitors: OverviewCompetitorComparison | null;
  canCreateKeyword: boolean;
  canManageProviders?: boolean;
  canRunChecks?: boolean;
  freeCheckBanner?: ReactNode;
  isCloud?: boolean;
  projectSnapshot?: ProjectOverviewItem | null;
  personal: {
    access: DashboardAccess;
    layout: DashboardLayout;
    preference: DashboardSurfacePreference;
    scopeKey: string;
    local?: LocalDashboardContext | null;
  };
  loadedProjections: readonly ProjectionId[];
  localReport?: LocalReport | null;
}) {
  const t = await getTranslations("shared.dashboardLayout");
  const projectRef = overview.publicId;
  const report = overview.qualityReport;
  const ready = (content: ReactNode) => ({ state: "ready" as const, content });
  const loaded = (projection: ProjectionId, content: ReactNode) =>
    failedProjections.includes(projection)
      ? { state: "error" as const }
      : loadedProjections.includes(projection)
        ? ready(content)
        : { state: "not_loaded" as const };
  const widgets: DashboardCompositorProps["widgets"] = {
    ...(personal.layout.widgets.some((widget) => widget.id === "domain_rating" && widget.visible)
      ? {
          domain_rating: ready(
            <div className="min-w-0 scroll-mt-24" id="domain-rating">
              <Suspense fallback={null}>
                <DomainRatingSection projectRef={projectRef} />
                <HashScrollAnchor targetId="domain-rating" />
              </Suspense>
            </div>,
          ),
        }
      : {}),
    ...(localReport
      ? {
          local_business_results: loaded(
            "local_business_observations",
            <LocalReportCard report={localReportSummary(localReport)} />,
          ),
        }
      : {}),
    visibility_history: loaded(
      "visibility_history",
      <OverviewReportHistoryCard history={overview.reportHistory} />,
    ),
    quality_history: loaded(
      "quality_history",
      <OverviewReportHistoryCard history={overview.reportHistory} quality />,
    ),
    contributors: loaded(
      "contributions",
      <OverviewContributorsCard
        rows={overview.contributors}
        report={report}
        projectRef={projectRef}
      />,
    ),
    organic_kpis: loaded(
      "organic_summary",
      <OverviewKpiGrid
        kpis={overview.kpis}
        projectRef={projectRef}
        qualityReport={overview.qualityReport}
        reportHistory={overview.reportHistory}
        trend={overview.trend}
        visibilityCoverage={overview.visibilityCoverage}
      />,
    ),
    ai_search_gsc: loaded(
      "ai_search_gsc",
      aiSearch && <AiSearchDashboardCard model={aiSearch} projectRef={projectRef} />,
    ),
    organic_conversions: loaded(
      "organic_conversions",
      <OrganicConversionsCard
        comparisonDays={overviewComparisonDays(overview.toolbar.rangeValue)}
        markers={overview.chartMarkers}
        model={overview.organicConversions}
        projectRef={projectRef}
      />,
    ),
    seo_cost: loaded("seo_cost", <SeoCostCard model={overview.seoCost} projectRef={projectRef} />),
    position_trend: loaded(
      "position_history",
      <PositionTrendCard
        data={overview.trend}
        empty={overview.trend.length === 0}
        markers={overview.chartMarkers}
        projectRef={projectRef}
        seriesLabel={overview.domain}
        takeaway={overview.trendTakeaway}
      />,
    ),
    position_distribution: loaded(
      "organic_summary",
      <PositionDistributionCard
        buckets={overview.distribution}
        empty={overview.distribution.every(({ count }) => count === 0)}
      />,
    ),
    recent_targets: loaded(
      "keyword_highlights",
      <HighlightLists
        lists={overview.highlights.filter(({ kind }) => kind === "recentlyAdded")}
        projectRef={projectRef}
      />,
    ),
    data_source: checkHealth
      ? loaded(
          "connection_details",
          <DataSourcePanel checkHealth={checkHealth} health={overview.dataSource} />,
        )
      : { state: "error" },
    by_market: loaded(
      "market_rollup",
      <ByMarketRollup
        device={overview.toolbar.deviceValue}
        projectRef={projectRef}
        rows={overview.byMarket}
      />,
    ),
    movers: loaded(
      "keyword_highlights",
      <HighlightLists
        lists={overview.highlights.filter(({ kind }) => kind !== "recentlyAdded")}
        projectRef={projectRef}
      />,
    ),
    ...(failedProjections.includes("competitor_comparison")
      ? { competitor_comparison: { state: "error" as const } }
      : competitors
        ? {
            competitor_comparison: loaded(
              "competitor_comparison",
              <OverviewCompetitorsCard data={competitors} projectRef={projectRef} />,
            ),
          }
        : {}),
  };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {projectSnapshot ? (
        <ProjectDashboardPulse isCloud={isCloud} project={projectSnapshot} />
      ) : null}
      <PersonalDashboardSurface
        key={personal.scopeKey}
        access={personal.access}
        layout={personal.layout}
        preference={personal.preference}
        widgets={widgets}
        integratedToolbar
        localControl={
          personal.local ? (
            <LocalSubjectControl local={personal.local} preference={personal.preference} />
          ) : undefined
        }
        shell={{
          scope: (
            <OverviewToolbar
              canCreateKeyword={canCreateKeyword}
              initialSelected={overview.toolbar}
              placement="inline"
              projectRef={projectRef}
            />
          ),
          mode: overview.projectReadOnly ? (
            <p className="text-sm text-fg-muted">{t("readOnly")}</p>
          ) : null,
          health:
            freeCheckBanner ||
            (checkHealth &&
              (overview.state !== "populated" ||
                checkHealth.failed24h.count > 0 ||
                checkHealth.connectionNotice)) ? (
              <>
                {freeCheckBanner}
                {freeCheckBanner && overview.serpProviderState === "missing" ? null : (
                  <OverviewSetupNotice
                    overview={overview}
                    checkHealth={checkHealth}
                    canCreateKeyword={canCreateKeyword}
                    canManageProviders={canManageProviders}
                    canRunChecks={canRunChecks}
                  />
                )}
                {checkHealth &&
                (checkHealth.failed24h.count > 0 || checkHealth.connectionNotice) ? (
                  <OverviewHealthBanners checkHealth={checkHealth} projectRef={projectRef} />
                ) : null}
              </>
            ) : null,
          budget:
            checkHealth?.budget.exhausted &&
            !(freeCheckBanner && overview.serpProviderState === "missing") ? (
              <p className="text-sm text-fg-muted">{t("budgetBlocked")}</p>
            ) : null,
          coverage: (
            <OverviewCoverageSummary
              emptyProject={overview.isEmpty}
              kpis={overview.kpis}
              projectRef={projectRef}
              report={report}
            />
          ),
        }}
      />
      <ViewAllKeywordsButton projectRef={projectRef} />
    </div>
  );
}
