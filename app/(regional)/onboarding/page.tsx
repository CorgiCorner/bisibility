import { OnboardingEntryAnalytics } from "@/components/analytics/OnboardingEntryAnalytics";
import { locationFieldValueFromKeywordLocation } from "@/components/keywords/location-field-value";
import { OnboardingPageHeading } from "@/components/onboarding/OnboardingPageHeading";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import {
  buildOnboardingStepHref,
  clampOnboardingStep,
  maxSupportedOnboardingStep,
  normalizeOnboardingDevices,
  normalizeOnboardingStep,
  type OnboardingFlowState,
} from "@/components/onboarding/onboarding-fixtures";
import type { OnboardingWizardActions } from "@/components/onboarding/onboarding-wizard-actions";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { createIntlTranslator } from "@/i18n/translator.server";
import { previewDefaultSettings } from "@/lib/actions/defaults-reviewed";
import { importTopQueries } from "@/lib/actions/keyword-suggest";
import { completeProjectOnboarding } from "@/lib/actions/project";
import {
  completeGooglePropertySelection,
  connectProvider,
  loadStoredGoogleProperties,
  saveStoredGoogleProperty,
  testConnection,
} from "@/lib/actions/providers";
import {
  getObservedPositions,
  listFirstCheckCandidates,
  runFirstCheckPreview,
} from "@/lib/actions/rank-check-preview";
import { fetchRankedKeywordSuggestions } from "@/lib/actions/ranked-keywords";
import { installSampleData } from "@/lib/actions/sample-data";
import { syncProjectTraffic } from "@/lib/actions/traffic-sync";
import { appExtensions } from "@/lib/app-extensions";
import { getInstanceAdminSession } from "@/lib/auth/instance-admin";
import {
  addKeywordsMatrix,
  createProjectMarket,
  updateDefaultRankCheckSettings,
} from "@/lib/capacity/client-actions";
import { explicitDeploymentDataRegionLabel } from "@/lib/deployment/deployment";
import { DEFAULT_MONTHLY_COST_CAP_CENTS } from "@/lib/metering/project-budget-bootstrap";
import { rankCheckBudgetCapCents } from "@/lib/metering/rank-check-budget-read";
import { MAX_ONBOARDING_WEBSITE_LENGTH } from "@/lib/onboarding/website";
import { isGoogleOAuthConfigured } from "@/lib/providers/analytics/google-client";
import { getPendingGoogleOAuthSetup } from "@/lib/providers/analytics/google-oauth-pending";
import { getQuerySession, requireReadableProject } from "@/lib/queries/_auth";
import {
  getOnboardingGscPropertyLabel,
  getOnboardingKeywordCount,
  getOnboardingKeywordTexts,
  getOnboardingLocationDetails,
  getOnboardingNextCheckAt,
  getOnboardingTrackingStartedAt,
} from "@/lib/queries/onboarding";
import { getRequestProjectDefaults } from "@/lib/queries/workspace-request-data";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { appPath } from "@/lib/routing/app-path";
import { serpDepthValues } from "@/lib/serp/constants";
import { redirect } from "next/navigation";
import { deriveOnboardingWebsite, saveOnboardingMarkets } from "./actions";
import { createOnboardingProject } from "./capacity-actions";
import { initialFirstCheckCandidates } from "./initial-first-check-candidates";
import { renderOnboardingDataSourceExtension } from "./onboarding-data-source";
import { resolveOnboardingLocations } from "./onboarding-location-state";
import {
  googleOAuthErrorMessage,
  gscCallbackSucceeded,
  type OnboardingSearchParamValue,
  paramValue,
  paramValues,
} from "./onboarding-page-params";
import { getOnboardingProviderState } from "./onboarding-provider-state";
import { renderQuickCreateOnboarding } from "./quick-create";
import { updateOnboardingProject } from "./update-project";

// Restore ownership matching with issue #863:
// import { saveMatchingScope } from "./actions";
type OnboardingPageProps = {
  searchParams?: Promise<Record<string, OnboardingSearchParamValue>>;
};

async function onboardingTranslator(
  runtime?: Awaited<ReturnType<typeof resolveRegionalDocumentLocale>>,
) {
  const resolvedRuntime = runtime ?? (await resolveRegionalDocumentLocale());
  const messages = await loadCoreMessages(resolvedRuntime.locale, ["onboarding"]);
  return createIntlTranslator(resolvedRuntime.locale, messages, {
    timeZone: resolvedRuntime.timeZone,
  });
}

export default async function OnboardingPage({ searchParams }: Readonly<OnboardingPageProps>) {
  const runtime = await resolveRegionalDocumentLocale();
  const t = await onboardingTranslator(runtime);
  const dataRegion = explicitDeploymentDataRegionLabel();
  const params = await searchParams;
  const websitePrefill = paramValue(params?.website)?.slice(0, MAX_ONBOARDING_WEBSITE_LENGTH);
  const requestedStep = paramValue(params?.step);
  const currentStep = normalizeOnboardingStep(params?.step);
  const workspaces = await listWorkspaces();
  const isChallenge = paramValue(params?.challenge) === "1";
  const isExplicitWizardStep = ["2", "3", "4"].includes(requestedStep ?? "");

  if (!isExplicitWizardStep) {
    return renderQuickCreateOnboarding({
      backLabel: t("onboarding.page.backToProjects"),
      challenge: isChallenge,
      dataResidencyMessage: dataRegion
        ? t("onboarding.residency.message", { region: dataRegion })
        : "",
      description: t("onboarding.quickCreate.description"),
      existingProjectCount: workspaces.filter((workspace) => !workspace.isSample).length,
      initialWebsite: websitePrefill,
      locale: runtime.locale,
      resultProjectRef: paramValue(params?.result)?.slice(0, 120),
      title: t("onboarding.quickCreate.title"),
    });
  }

  // Use a project URL directly: /app can return unfinished accounts to onboarding.
  const returnWorkspace =
    workspaces.find((workspace) => workspace.isDefault) ??
    workspaces.find((workspace) => workspace.onboardingCompletedAt) ??
    workspaces[0];
  const requestedProjectId = paramValue(params?.projectId) ?? null;
  const gscJustConnected = gscCallbackSucceeded(params);
  // Explicit new-project and landing website handoffs must not resume an existing project.
  const isNewWorkspace = paramValue(params?.new) === "1" || Boolean(websitePrefill);
  const activeProjectRef = isNewWorkspace
    ? null
    : (requestedProjectId ?? workspaces[0]?.publicId ?? null);
  const [projectScope, session] = await Promise.all([
    activeProjectRef ? requireReadableProject(activeProjectRef) : Promise.resolve(null),
    activeProjectRef ? Promise.resolve(null) : getQuerySession().catch(() => null),
  ]);
  const actorId = projectScope?.actor.id ?? session?.user.id ?? null;
  const project = projectScope?.project ?? null;
  const projectId = project?.publicId ?? null;
  const googleStatus = paramValue(params?.google);
  const googleProvider = paramValue(params?.provider);
  const [
    keywordCount,
    initialKeywordTexts,
    providerState,
    connectedGscPropertyLabel,
    googleOAuth,
    projectDefaults,
    nextCheckAt,
    trackingStartedAt,
    monthlyCapCents,
  ] = project
    ? await Promise.all([
        getOnboardingKeywordCount(project.publicId),
        getOnboardingKeywordTexts(project.publicId),
        getOnboardingProviderState(project.publicId),
        getOnboardingGscPropertyLabel(project.id),
        googleStatus === "select" && googleProvider === "gsc"
          ? getPendingGoogleOAuthSetup(project.publicId)
          : googleStatus === "error" && googleProvider === "gsc"
            ? {
                error: googleOAuthErrorMessage(t, paramValue(params?.reason)),
                properties: [],
              }
            : null,
        getRequestProjectDefaults(project.id),
        getOnboardingNextCheckAt(project.publicId),
        getOnboardingTrackingStartedAt(project.publicId),
        rankCheckBudgetCapCents(project.id),
      ])
    : [
        0,
        [],
        await getOnboardingProviderState(null),
        null,
        null,
        null,
        null,
        null,
        DEFAULT_MONTHLY_COST_CAP_CENTS,
      ];
  const initialKeywordText = initialKeywordTexts[0] ?? null;
  const locations = await resolveOnboardingLocations({
    countryValues: paramValues(params?.country),
    locValues: paramValues(params?.loc),
    projectId,
  });
  const deviceValues = paramValues(params?.device);
  const devices =
    deviceValues.length > 0
      ? normalizeOnboardingDevices(deviceValues)
      : normalizeOnboardingDevices(projectDefaults?.device ? [projectDefaults.device] : undefined);
  const flowState: OnboardingFlowState = {
    ...(paramValue(params?.challenge) === "1" ? { challenge: true } : {}),
    devices,
    locations,
    projectId,
    providerId: paramValue(params?.providerId) ?? providerState.providerId,
  };
  const initialProject = project
    ? {
        ...project,
        trackingStartedAt,
        device: projectDefaults?.device ?? undefined,
        frequency: projectDefaults?.frequency,
        cronExpression: projectDefaults?.cronExpression,
        jitterMinutes: projectDefaults?.jitterMinutes,
        serpDepth: serpDepthValues.find((depth) => depth === projectDefaults?.serpDepth),
        timezone: projectDefaults?.timezone ?? "UTC",
      }
    : null;

  // A workspace row can exist before the user names a domain. Skipping to
  // Connect data / Verify domain would hide the required website field.
  if (project?.domain && currentStep === 1 && !requestedStep) {
    redirect(buildOnboardingStepHref(2, flowState));
  }

  if (!project?.domain && currentStep > 1) {
    redirect(buildOnboardingStepHref(1, project || flowState.challenge ? flowState : undefined));
  }

  const supportedStep = clampOnboardingStep(
    currentStep,
    maxSupportedOnboardingStep({
      keywordCount,
      projectId: project?.domain ? projectId : null,
    }),
  );

  if (supportedStep !== currentStep) {
    redirect(buildOnboardingStepHref(supportedStep, flowState));
  }

  const checkLimit = Math.max(1, locations.length * devices.length);
  const actions = {
    addKeywordsAction: addKeywordsMatrix,
    completeGooglePropertySelectionAction: completeGooglePropertySelection,
    completeOnboardingAction: completeProjectOnboarding,
    connectProviderAction: connectProvider,
    createMarketAction: createProjectMarket,
    createProjectAction: createOnboardingProject,
    updateProjectAction: updateOnboardingProject,
    deriveWebsiteAction: deriveOnboardingWebsite,
    getObservedPositionsAction: getObservedPositions,
    importTopQueriesAction: importTopQueries,
    fetchRankedKeywordSuggestionsAction: fetchRankedKeywordSuggestions,
    installSampleDataAction: (await getInstanceAdminSession()) ? installSampleData : undefined,
    loadStoredGooglePropertiesAction: loadStoredGoogleProperties,
    listFirstCheckCandidatesAction: listFirstCheckCandidates,
    runFirstCheckPreviewAction: runFirstCheckPreview,
    saveMarketsAction: saveOnboardingMarkets,
    saveStoredGooglePropertyAction: saveStoredGoogleProperty,
    // saveMatchingScopeAction: saveMatchingScope, // Restore with issue #863.
    syncProjectTrafficAction: syncProjectTraffic,
    testProviderConnectionAction: testConnection,
    previewProjectDefaultsAction: previewDefaultSettings,
    updateProjectDefaultsAction: updateDefaultRankCheckSettings,
  } satisfies OnboardingWizardActions;

  return renderOnboardingDataSourceExtension(
    <>
      <OnboardingPageHeading
        backLink={
          returnWorkspace
            ? {
                href: appPath(returnWorkspace.publicId, "dashboard"),
                label: t("onboarding.page.backToProjects"),
              }
            : undefined
        }
        title={t("onboarding.page.title")}
        description={t("onboarding.page.description")}
      />

      <OnboardingEntryAnalytics />
      <OnboardingWizard
        actions={actions}
        costCalculatorPath={appExtensions.onboardingCostCalculatorPath(runtime.locale)}
        costPerCheckCents={providerState.costPerCheckCents}
        dataResidencyMessage={
          dataRegion ? t("onboarding.residency.message", { region: dataRegion }) : ""
        }
        gscJustConnected={gscJustConnected}
        gscOAuthConfigured={isGoogleOAuthConfigured()}
        gscGoogleOAuth={googleOAuth}
        gscPropertyLabel={connectedGscPropertyLabel}
        hasAnalyticsSource={providerState.hasAnalyticsSource}
        hasOtherAnalyticsSource={providerState.hasOtherAnalyticsSource}
        initialFlowState={flowState}
        initialLocationSelections={(await getOnboardingLocationDetails(locations)).map((row) =>
          locationFieldValueFromKeywordLocation(row),
        )}
        initialKeywordCount={keywordCount}
        initialKeywordText={initialKeywordText}
        initialKeywordDraft={initialKeywordTexts.join("\n")}
        initialFirstCheckCandidates={
          await initialFirstCheckCandidates(currentStep, projectId, initialKeywordText, checkLimit)
        }
        initialProject={initialProject}
        initialWebsite={project?.domain ? undefined : websitePrefill}
        initialSerpConnections={providerState.serpConnections}
        initialStep={currentStep}
        monthlyCapCents={monthlyCapCents}
        nextCheckAt={nextCheckAt?.toISOString() ?? null}
        providerConnected={providerState.providerConnected}
        rankedKeywordConnections={providerState.rankedKeywordConnections}
      />
    </>,
    projectScope,
    {
      actorId,
      locale: runtime.locale,
      providerConnected: providerState.providerConnected,
      returnPath: buildOnboardingStepHref(currentStep === 2 ? 2 : 4, flowState),
    },
  );
}
