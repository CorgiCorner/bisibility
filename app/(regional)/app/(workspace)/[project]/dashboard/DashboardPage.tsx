import { DashboardComparisonSurface } from "@/components/dashboard-competitors/DashboardComparisonSurface";
import { DashboardScopeUnavailable } from "@/components/dashboard-layout/DashboardScopeUnavailable";
import { DomainRatingSection } from "@/components/domain-rating/DomainRatingSection";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { OverviewDashboardView } from "@/components/overview/OverviewDashboardView";
import { OverviewPersonalDashboard } from "@/components/overview/OverviewPersonalDashboard";
import { OverviewSkeleton } from "@/components/overview/OverviewSkeleton";
import {
  renderDashboardActivationExtension,
  renderDashboardFreeCheckExtension,
} from "@/components/shell/DashboardActivationExtension";
import { PageContent } from "@/components/shell/PageContent";
import { DashboardLoadingFallback } from "@/components/tracking-loading/DashboardLoading";
import { HashScrollAnchor } from "@/components/ui/HashScrollAnchor";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import type { AppLocale } from "@/i18n/config";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import {
  BusinessLocationConflictError,
  BusinessLocationUnavailableError,
} from "@/lib/business-location-store/errors";
import type { ProjectionId } from "@/lib/dashboard-layout/types";
import { deploymentMode } from "@/lib/deployment/deployment";
import { requireReadableProject, resolveProjectAccess } from "@/lib/queries/_auth";
import { getCheckHealth } from "@/lib/queries/check-health";
import { optionalDashboardRead } from "@/lib/queries/dashboard-optional-read";
import { loadDashboardPersonalContext } from "@/lib/queries/dashboard-personal-context";
import { getOverview, parseOverviewFilters } from "@/lib/queries/overview";
import { getOverviewCompetitors } from "@/lib/queries/overview-competitors";
import { overviewComparisonDays } from "@/lib/queries/overview-filters";
import { getProjectOverviewSnapshot } from "@/lib/queries/projects-overview";
import {
  RankReportCapacityError,
  RankReportSnapshotConflictError,
} from "@/lib/rank-reports/errors";
import { readProjectAiSearchSummary } from "@/lib/search-insights/queries/ai-search-summary";
import { Suspense } from "react";

type OverviewPageProps = {
  params: Promise<{ project: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

async function OverviewData({
  conversionSource,
  filters,
  isSample,
  locale,
  projectRef,
  explicitPreset,
  explicitLocalSubject,
  explicitComparison,
  scopeParams,
}: Readonly<{
  conversionSource?: string | null;
  filters: ReturnType<typeof parseOverviewFilters>;
  isSample: boolean;
  locale: AppLocale;
  projectRef: import("@/lib/routing/app-path").ProjectRef;
  explicitPreset: string | string[] | undefined;
  explicitLocalSubject: string | string[] | undefined;
  explicitComparison: string | string[] | undefined;
  scopeParams: import("@/lib/dashboard-competitors/scope").ExplicitDashboardScope;
}>) {
  const readable = await requireReadableProject(projectRef);
  const reauthorize = () => requireReadableProject(projectRef);
  const now = new Date();
  const personal = isSample
    ? null
    : await loadDashboardPersonalContext(projectRef, explicitPreset, {
        localSubject: explicitLocalSubject,
        asOf: now,
        comparison: explicitComparison,
        filters,
        scopeParams,
      });
  // An explicit unresolved Local/Competitors preset never falls back to a broad General aggregation.
  if (
    personal &&
    (personal.invalidPreset || !personal.composition.projections.all.includes("coverage_summary"))
  )
    return <DashboardScopeUnavailable personal={personal} />;
  if (personal?.composition.layout.preset === "competitors") {
    const health = await optionalDashboardRead(
      () => getCheckHealth(projectRef, { now }),
      reauthorize,
    );
    return <DashboardComparisonSurface personal={personal} checkHealth={health.value} />;
  }
  const result = await Promise.all([
    getOverview(projectRef, {
      conversionSource,
      filters,
      now,
      projections: personal?.composition.projections.all,
      localSelection: personal?.local?.selection ?? undefined,
    }),
    optionalDashboardRead(() => getCheckHealth(projectRef, { now }), reauthorize),
    isSample || !personal?.composition.projections.all.includes("competitor_comparison")
      ? Promise.resolve({ state: "ready" as const, value: null })
      : optionalDashboardRead(() => getOverviewCompetitors(projectRef, filters, now), reauthorize),
    optionalDashboardRead(() => getProjectOverviewSnapshot(projectRef), reauthorize),
    personal?.composition.projections.all.includes("ai_search_gsc")
      ? optionalDashboardRead(
          () =>
            readProjectAiSearchSummary(readable.project.id, overviewComparisonDays(filters.range)),
          reauthorize,
        )
      : null,
  ]).catch((error: unknown) => {
    if (
      personal?.local &&
      (error instanceof RankReportCapacityError ||
        error instanceof RankReportSnapshotConflictError ||
        error instanceof BusinessLocationConflictError ||
        error instanceof BusinessLocationUnavailableError)
    )
      return {
        failure:
          error instanceof RankReportCapacityError
            ? ("capacity" as const)
            : ("unavailable" as const),
      };
    throw error;
  });
  if (!Array.isArray(result)) {
    if (!personal) throw new Error("Dashboard scope is unavailable.");
    return (
      <DashboardScopeUnavailable
        personal={{
          ...personal,
          local: personal.local
            ? {
                ...personal.local,
                state: result.failure,
                selection: null,
              }
            : null,
        }}
      />
    );
  }
  const [overview, healthRead, competitorRead, snapshotRead, aiSearch] = result;
  const checkHealth = healthRead.value;
  const competitors = competitorRead.value;
  const projectSnapshot = snapshotRead.value;
  const isCloud = deploymentMode() === "cloud";
  const failedProjections: ProjectionId[] = [
    ...(aiSearch?.state === "error" ? ["ai_search_gsc" as const] : []),
    ...(healthRead.state === "error" ? ["connection_details" as const] : []),
    ...(competitorRead.state === "error" ? ["competitor_comparison" as const] : []),
  ];
  const state = overview.state ?? (overview.isEmpty ? "empty" : "populated");
  const role = getProjectRole(readable.actor, readable.project.id);
  const freeCheckBanner =
    isSample || state === "populated"
      ? null
      : await renderDashboardFreeCheckExtension({ locale, projectRef });

  if (personal)
    return (
      <OverviewPersonalDashboard
        overview={{ ...overview, state }}
        aiSearch={aiSearch?.value ?? null}
        checkHealth={checkHealth}
        failedProjections={failedProjections}
        competitors={competitors}
        canCreateKeyword={canProjectAction(role, "create", "keyword")}
        canManageProviders={canProjectAction(role, "manage", "provider_connection")}
        canRunChecks={canProjectAction(role, "update", "keyword")}
        freeCheckBanner={freeCheckBanner}
        isCloud={isCloud}
        loadedProjections={personal.composition.projections.all}
        localReport={overview.localReport}
        projectSnapshot={projectSnapshot}
        personal={{
          access: personal.access,
          layout: personal.composition.layout,
          preference: personal.preference,
          scopeKey: personal.scopeKey,
          local: personal.local,
        }}
      />
    );

  return (
    <>
      <OverviewDashboardView
        competitors={competitors}
        canCreateKeyword={canProjectAction(role, "create", "keyword")}
        canManageProviders={canProjectAction(role, "manage", "provider_connection")}
        canRunChecks={canProjectAction(role, "update", "keyword")}
        checkHealth={checkHealth}
        freeCheckBanner={freeCheckBanner}
        isCloud={isCloud}
        isSample={isSample}
        overview={{ ...overview, state }}
        projectSnapshot={projectSnapshot}
      />
      {!isSample ? (
        <div className="mt-4 grid grid-cols-1 gap-4 scroll-mt-24" id="domain-rating">
          <Suspense fallback={null}>
            <DomainRatingSection projectRef={projectRef} />
            <HashScrollAnchor targetId="domain-rating" />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}

async function DashboardActivation({
  locale,
  projectRef,
}: Readonly<{ locale: AppLocale; projectRef: string }>) {
  return renderDashboardActivationExtension({ locale, projectRef });
}

export default async function DashboardPage({
  params: routeParams,
  searchParams,
}: Readonly<OverviewPageProps>) {
  const { project } = await routeParams;
  const [{ isSample, publicId }, search, runtime] = await Promise.all([
    resolveProjectAccess(project),
    searchParams,
    resolveRegionalDocumentLocale(),
  ]);
  const filters = parseOverviewFilters(search);
  const messages = await loadCoreMessages(runtime.locale, [
    "shared",
    "shell",
    "projectDashboard",
    "projectUsageCosts",
  ]);

  return (
    <PageContent>
      <FeatureMessagesProvider
        locale={runtime.locale}
        messages={messages}
        timeZone={runtime.timeZone}
      >
        <Suspense
          fallback={
            isSample ? (
              <OverviewSkeleton />
            ) : (
              <DashboardLoadingFallback
                preset={
                  search?.dashboardView === "general" ||
                  search?.dashboardView === "local" ||
                  search?.dashboardView === "competitors"
                    ? search.dashboardView
                    : undefined
                }
              />
            )
          }
        >
          <OverviewData
            conversionSource={Array.isArray(search?.conv) ? search.conv[0] : search?.conv}
            filters={filters}
            isSample={isSample}
            locale={runtime.locale}
            projectRef={publicId}
            explicitPreset={search?.dashboardView}
            explicitLocalSubject={search?.dashboardLocalSubject}
            explicitComparison={search?.dashboardCompetitorView}
            scopeParams={{ device: search?.device, market: search?.market, tag: search?.tag }}
          />
        </Suspense>
        {isSample ? null : (
          // After the dashboard content: the setup is seen before any activation prompt.
          <Suspense fallback={null}>
            <DashboardActivation locale={runtime.locale} projectRef={publicId} />
          </Suspense>
        )}
      </FeatureMessagesProvider>
    </PageContent>
  );
}
