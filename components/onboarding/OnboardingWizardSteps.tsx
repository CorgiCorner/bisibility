"use client";

import {
  buildOnboardingStepHref,
  type OnboardingFlowState,
  type OnboardingStepNumber,
} from "@/components/onboarding/onboarding-fixtures";
import type { OnboardingWizardActions } from "@/components/onboarding/onboarding-wizard-actions";
import type {
  OnboardingDraft,
  OnboardingProject,
} from "@/components/onboarding/onboarding-wizard-state";
import { StepAddKeywords } from "@/components/onboarding/steps/StepAddKeywords";
import {
  StepConnectGscCard,
  StepConnectGscSetupNotice,
} from "@/components/onboarding/steps/StepConnectGscCard";
import { StepConnectProvider } from "@/components/onboarding/steps/StepConnectProvider";
import type { ConnectedProviderMap } from "@/components/onboarding/steps/StepConnectProvider.fields";
import { StepCreateProject } from "@/components/onboarding/steps/StepCreateProject";
import { StepFirstCheck } from "@/components/onboarding/steps/StepFirstCheck";
import { StepVerifyDomain } from "@/components/onboarding/steps/StepVerifyDomain";
import { Button } from "@/components/ui/Button";
import type { FirstCheckCandidate } from "@/lib/actions/rank-check-preview-result";
import type { GoogleOAuthSetup } from "@/lib/integrations/types";
import type { RankedKeywordConnection } from "@/lib/ranked-keywords/service";
import { useTranslations } from "next-intl";

export type OnboardingWizardStepsProps = {
  actions: OnboardingWizardActions;
  costCalculatorPath?: string;
  currentStep: OnboardingStepNumber;
  connectedProviderId?: string | null;
  dataResidencyMessage: string;
  domainVerified?: boolean;
  draft: OnboardingDraft;
  flowState: OnboardingFlowState;
  freeOfferMode?: boolean;
  gscJustConnected: boolean;
  gscGoogleOAuth?: GoogleOAuthSetup | null;
  gscOAuthConfigured: boolean;
  gscPropertyLabel?: string | null;
  hasAnalyticsSource: boolean;
  hasConnectedProvider: boolean;
  initialSerpConnections?: ConnectedProviderMap;
  initialKeywordText?: string | null;
  initialFirstCheckCandidates?: FirstCheckCandidate[];
  keywordCount: number;
  monthlyCapCents: number;
  nextCheckAt?: string | null;
  project: OnboardingProject | null;
  projectedCostPerCheckCents: number | null;
  rankedKeywordConnections: RankedKeywordConnection[];
  verifyStepActive?: boolean;
  onBackToVerify?: () => void;
  onSwitchToOwnKey?: () => void;
  onCreateProjectComplete: NonNullable<Parameters<typeof StepCreateProject>[0]["onComplete"]>;
  onKeywordsSavingChange?: (saving: boolean) => void;
  onKeywordsChange: NonNullable<Parameters<typeof StepAddKeywords>[0]["onKeywordsChange"]>;
  onMarketsChange: NonNullable<Parameters<typeof StepAddKeywords>[0]["onMarketsChange"]>;
  onKeywordsComplete: NonNullable<Parameters<typeof StepAddKeywords>[0]["onComplete"]>;
  onProviderComplete: NonNullable<Parameters<typeof StepConnectProvider>[0]["onComplete"]>;
  onInlineProviderComplete: NonNullable<Parameters<typeof StepConnectProvider>[0]["onComplete"]>;
  onProviderContinueDisabledChange: NonNullable<
    Parameters<typeof StepConnectProvider>[0]["onContinueDisabledChange"]
  >;
  onFirstCheckBack?: () => void;
  onTimezoneChange?: (timezone: string) => Promise<void> | void;
};

export function OnboardingWizardSteps({
  actions,
  costCalculatorPath,
  currentStep,
  connectedProviderId,
  dataResidencyMessage,
  domainVerified = false,
  draft,
  flowState,
  freeOfferMode = false,
  gscJustConnected,
  gscGoogleOAuth,
  gscOAuthConfigured,
  gscPropertyLabel,
  hasAnalyticsSource,
  hasConnectedProvider,
  initialSerpConnections,
  initialKeywordText,
  initialFirstCheckCandidates,
  keywordCount,
  monthlyCapCents,
  nextCheckAt,
  project,
  projectedCostPerCheckCents,
  rankedKeywordConnections,
  verifyStepActive = false,
  onBackToVerify,
  onSwitchToOwnKey,
  onCreateProjectComplete,
  onKeywordsChange,
  onKeywordsSavingChange,
  onMarketsChange,
  onKeywordsComplete,
  onProviderComplete,
  onInlineProviderComplete,
  onProviderContinueDisabledChange,
  onFirstCheckBack,
  onTimezoneChange,
}: Readonly<OnboardingWizardStepsProps>) {
  const tVerify = useTranslations("onboarding.verifyDomain");
  const renderGscOption = (verifyPresentation?: {
    badge?: string;
    description: string;
    title: string;
  }) => (
    <StepConnectGscCard
      completePropertySelection={actions.completeGooglePropertySelectionAction}
      configured={gscOAuthConfigured}
      connectedPropertyLabel={gscPropertyLabel}
      googleOAuth={gscGoogleOAuth}
      justConnected={gscJustConnected}
      loadStoredProperties={actions.loadStoredGooglePropertiesAction}
      projectId={project?.publicId ?? flowState.projectId}
      returnPath={buildOnboardingStepHref(2, flowState)}
      saveStoredProperty={actions.saveStoredGooglePropertyAction}
      verifyPresentation={verifyPresentation}
    />
  );

  return (
    <>
      {currentStep === 1 ? (
        <StepCreateProject
          createProjectAction={actions.createProjectAction}
          updateProjectAction={actions.updateProjectAction}
          dataResidencyMessage={dataResidencyMessage}
          defaultValues={draft.createProject}
          deriveWebsiteAction={actions.deriveWebsiteAction}
          flowState={flowState}
          initialProject={project}
          onComplete={onCreateProjectComplete}
          showFreeCheckHint={freeOfferMode}
        />
      ) : null}
      {currentStep === 2 ? (
        verifyStepActive && onSwitchToOwnKey ? (
          <StepVerifyDomain
            analyticsNotice={<StepConnectGscSetupNotice configured={gscOAuthConfigured} />}
            analyticsOption={renderGscOption({
              badge: tVerify("gscBadge"),
              description: tVerify("gscDescription"),
              title: tVerify("gscCardTitle"),
            })}
            domainVerified={domainVerified}
            onSwitchToOwnKey={onSwitchToOwnKey}
          />
        ) : (
          <div className="grid gap-4">
            {onBackToVerify ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-accent/30 bg-bg-subtle px-4 py-3 text-xs text-fg">
                <span className="font-medium">{tVerify("backToVerifyPrompt")}</span>
                <Button onClick={onBackToVerify} size="xs" type="button" variant="secondary">
                  {tVerify("backToVerify")}
                </Button>
              </div>
            ) : null}
            <StepConnectProvider
              analyticsNotice={<StepConnectGscSetupNotice configured={gscOAuthConfigured} />}
              analyticsOption={renderGscOption()}
              connectProviderAction={actions.connectProviderAction}
              defaultValues={draft.connectProvider}
              flowState={flowState}
              initialConnections={initialSerpConnections}
              onComplete={onProviderComplete}
              onContinueDisabledChange={onProviderContinueDisabledChange}
              testProviderConnectionAction={actions.testProviderConnectionAction}
            />
          </div>
        )
      ) : null}
      {currentStep === 3 ? (
        <StepAddKeywords
          addKeywordsAction={actions.addKeywordsAction}
          calculatorPath={costCalculatorPath}
          costPerCheckCents={projectedCostPerCheckCents}
          createMarketAction={actions.createMarketAction}
          defaultValues={draft.addKeywords}
          fetchRankedKeywordSuggestionsAction={actions.fetchRankedKeywordSuggestionsAction}
          flowState={flowState}
          hasAnalyticsSource={hasAnalyticsSource}
          importTopQueriesAction={actions.importTopQueriesAction}
          monthlyCapCents={monthlyCapCents}
          onComplete={onKeywordsComplete}
          onKeywordsChange={onKeywordsChange}
          onSavingChange={onKeywordsSavingChange}
          onMarketsChange={onMarketsChange}
          projectDomain={project?.domain ?? undefined}
          rankedKeywordConnections={rankedKeywordConnections}
          saveMarketsAction={actions.saveMarketsAction}
          trackingDefaults={draft.schedule}
          updateProjectDefaultsAction={actions.updateProjectDefaultsAction}
          previewProjectDefaultsAction={actions.previewProjectDefaultsAction}
        />
      ) : null}
      {currentStep === 4 ? (
        <StepFirstCheck
          completeOnboardingAction={actions.completeOnboardingAction}
          connectProviderAction={actions.connectProviderAction}
          defaults={draft.schedule}
          flowState={flowState}
          getObservedPositionsAction={actions.getObservedPositionsAction}
          hasAnalyticsSource={hasAnalyticsSource}
          keywordCount={keywordCount}
          keywordDraft={draft.addKeywords.keywords}
          initialConnections={initialSerpConnections}
          initialKeywordText={initialKeywordText}
          initialFirstCheckCandidates={initialFirstCheckCandidates}
          nextCheckAt={nextCheckAt}
          onProviderConnected={onInlineProviderComplete}
          providerDefaultValues={draft.connectProvider}
          projectedCostPerCheckCents={projectedCostPerCheckCents}
          listFirstCheckCandidatesAction={actions.listFirstCheckCandidatesAction}
          project={project}
          providerConnected={hasConnectedProvider}
          providerId={connectedProviderId}
          runFirstCheckPreviewAction={actions.runFirstCheckPreviewAction}
          saveMarketsAction={actions.saveMarketsAction}
          testProviderConnectionAction={actions.testProviderConnectionAction}
          onBack={onFirstCheckBack}
          onTimezoneChange={onTimezoneChange}
        />
      ) : null}
    </>
  );
}
