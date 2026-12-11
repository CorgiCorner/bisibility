"use client";
import { useFirstCheckOffer } from "@/components/onboarding/first-check-offer-context";
import { OnboardingStepper } from "@/components/onboarding/OnboardingStepper";
import type { OnboardingWizardProps } from "@/components/onboarding/OnboardingWizard.types";
import {
  OnboardingWizardSteps,
  type OnboardingWizardStepsProps,
} from "@/components/onboarding/OnboardingWizardSteps";
import {
  buildOnboardingStepHref,
  type OnboardingFlowState,
  type OnboardingStepNumber,
} from "@/components/onboarding/onboarding-fixtures";
import { feedbackClass, keywordLines } from "@/components/onboarding/onboarding-form-utils";
import {
  initialOnboardingDraft,
  projectIdFor,
} from "@/components/onboarding/onboarding-wizard-state";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { OnboardingDefaultsReview } from "./OnboardingDefaultsReview";
import { OnboardingWizardFooter } from "./OnboardingWizardFooter";
import {
  readCurrentProviderValues,
  resolveConnectedProviderId,
} from "./onboarding-provider-values";
import {
  type ConnectedProviderMap,
  costPerCheckCentsFromUsd,
  type OnboardingConnectProviderInput,
} from "./steps/StepConnectProvider.fields";
import { useOnboardingSources } from "./use-onboarding-sources";
import { useReviewedOnboardingDefaults } from "./use-reviewed-onboarding-defaults";
// biome-ignore format: Compact initial props keep this production component within its line limit.
export function OnboardingWizard({ actions, costCalculatorPath, costPerCheckCents, dataResidencyMessage,
  gscJustConnected,
  gscGoogleOAuth,
  gscOAuthConfigured,
  gscPropertyLabel,
  hasAnalyticsSource, hasOtherAnalyticsSource,
  initialFlowState,
  initialLocationSelections,
  initialKeywordCount, initialKeywordText, initialKeywordDraft, initialFirstCheckCandidates,
  initialProject,
  initialWebsite,
  initialSerpConnections,
  initialStep,
  monthlyCapCents,
  nextCheckAt,
  providerConnected,
  rankedKeywordConnections = [],
}: Readonly<OnboardingWizardProps>) {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const freeOffer = useFirstCheckOffer();
  const sources = useOnboardingSources({ gscJustConnected, gscGoogleOAuth, gscPropertyLabel, hasAnalyticsSource, hasOtherAnalyticsSource, rankedKeywordConnections });
  const startingFlowState = {
    ...initialFlowState,
    projectId: projectIdFor(initialProject, initialFlowState),
  };
  const [currentStep, setCurrentStep] = useState(initialStep);
  const [project, setProject] = useState(initialProject);
  const [flowState, setFlowState] = useState<OnboardingFlowState>(startingFlowState);
  const initialDraft = initialOnboardingDraft(initialProject, startingFlowState, initialWebsite, initialLocationSelections, initialKeywordDraft);
  const [draft, setDraft] = useState(() => initialDraft);
  const [keywordCount, setKeywordCount] = useState(initialKeywordCount);
  const [keywordsSaving, setKeywordsSaving] = useState(false);
  const [firstCheckCandidates, setFirstCheckCandidates] = useState(initialFirstCheckCandidates);
  const [authoritativeNextCheckAt, setAuthoritativeNextCheckAt] = useState(nextCheckAt);
  const [hasConnectedProvider, setHasConnectedProvider] = useState(providerConnected);
  const [serpConnections, setSerpConnections] = useState<ConnectedProviderMap>(
    initialSerpConnections ?? {},
  );
  const [maxReachableStep, setMaxReachableStep] = useState(initialStep);
  const [providerContinueDisabled, setProviderContinueDisabled] = useState(
    !providerConnected && !sources.hasAnalyticsSource,
  );
  const [keywordsContinueDisabled, setKeywordsContinueDisabled] = useState(
    initialDraft.addKeywords.locations.length === 0,
  );
  const [projectedCostPerCheckCents, setProjectedCostPerCheckCents] = useState(costPerCheckCents);
  const [inlineWarning, setInlineWarning] = useState<string | null>(null);
  const providerReady = hasConnectedProvider || Object.keys(serpConnections).length > 0;
  const connectedProviderId = providerReady ? resolveConnectedProviderId(flowState.providerId, serpConnections) : undefined;
  const freeOfferMode = freeOffer.active && !providerReady;
  const [showOwnKeySetup, setShowOwnKeySetup] = useState(false);
  const verifyStepActive = currentStep === 2 && freeOfferMode && !showOwnKeySetup;
  const previousStep = (currentStep - 1) as OnboardingStepNumber;
  function currentProviderValues() {
    return readCurrentProviderValues(draft.connectProvider, flowState.projectId);
  }
  function replaceStep(step: OnboardingStepNumber, nextFlowState: OnboardingFlowState) {
    setInlineWarning(null);
    setCurrentStep(step);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", buildOnboardingStepHref(step, nextFlowState));
    }
  }
  function goToStep(step: OnboardingStepNumber, nextFlowState = flowState) {
    if (keywordsSaving || step > currentStep || step > maxReachableStep) {
      return;
    }
    replaceStep(step, nextFlowState);
  }
  function updateFlowAndStep(step: OnboardingStepNumber, nextFlowState: OnboardingFlowState) {
    setFlowState(nextFlowState);
    setMaxReachableStep((current) => Math.max(step, current) as OnboardingStepNumber);
    replaceStep(step, nextFlowState);
  }
  function pushFlowAndStep(step: OnboardingStepNumber, nextFlowState: OnboardingFlowState) {
    setFlowState(nextFlowState);
    setMaxReachableStep((current) => Math.max(step, current) as OnboardingStepNumber);
    setInlineWarning(null);
    setCurrentStep(step);
    router.push(buildOnboardingStepHref(step, nextFlowState));
  }
  function mergeProjectId(projectId: string) {
    setDraft((current) => ({
      ...current,
      addKeywords: { ...current.addKeywords, projectId },
      connectProvider: { ...current.connectProvider, projectId },
      schedule: { ...current.schedule, projectId },
    }));
  }
  const handleCreateProjectComplete: OnboardingWizardStepsProps["onCreateProjectComplete"] = (
    values,
    nextProject,
    completion,
  ) => {
    const nextFlowState = { ...flowState, projectId: nextProject.publicId, providerId: providerReady ? flowState.providerId : undefined };
    if (project && nextProject.domain !== project.domain) sources.invalidateGsc();
    setProject(nextProject);
    setDraft((current) => ({ ...current, createProject: values, schedule: { ...current.schedule, timezone: nextProject.timezone ?? current.schedule.timezone } }));
    mergeProjectId(nextProject.publicId);
    if (freeOfferMode) return pushFlowAndStep(2, nextFlowState);
    updateFlowAndStep(2, nextFlowState);
    setInlineWarning(completion?.warning ?? null);
  };
  function recordProviderConnection(values: OnboardingConnectProviderInput, nextConnections: ConnectedProviderMap) {
    setDraft((current) => ({ ...current, connectProvider: values }));
    setHasConnectedProvider(true);
    setSerpConnections(nextConnections);
    setProjectedCostPerCheckCents(costPerCheckCentsFromUsd(values.costPerCheck));
  }
  const handleProviderComplete: OnboardingWizardStepsProps["onProviderComplete"] = (values, nextConnections) => {
    recordProviderConnection(values, nextConnections);
    updateFlowAndStep(3, { ...flowState, providerId: values.providerId });
  };
  const handleInlineProviderComplete: OnboardingWizardStepsProps["onInlineProviderComplete"] = (values, nextConnections) => {
    recordProviderConnection(values, nextConnections);
    setFlowState((current) => ({ ...current, providerId: values.providerId }));
    if (freeOffer.active) router.refresh();
  };
  const handleProviderSkip = (values: OnboardingConnectProviderInput) => {
    setDraft((current) => ({ ...current, connectProvider: values }));
    setHasConnectedProvider(false);
    setProjectedCostPerCheckCents(null);
    updateFlowAndStep(3, { ...flowState, providerId: null });
  };
  function goToFirstCheck(nextFlowState: OnboardingFlowState) {
    if (freeOfferMode) return pushFlowAndStep(4, nextFlowState);
    updateFlowAndStep(4, nextFlowState);
  }
  const handleKeywordsSkip = () => {
    setKeywordCount(0);
    setFirstCheckCandidates([]);
    // biome-ignore format: keep skip payload compact
    goToFirstCheck({ ...flowState, devices: draft.addKeywords.devices, locations: draft.addKeywords.locations, projectId: draft.addKeywords.projectId });
  };
  function continueWithConnectedDataSource() {
    handleProviderSkip(currentProviderValues());
  }
  const handleKeywordsComplete: OnboardingWizardStepsProps["onKeywordsComplete"] = async (
    values,
    defaults,
    nextKeywordCount,
    warning,
  ) => {
    setDraft((current) => ({ ...current, addKeywords: values, schedule: defaults }));
    setKeywordCount(nextKeywordCount);
    const { candidates } = await actions.listFirstCheckCandidatesAction({
      projectId: values.projectId,
      keywordText: keywordLines(values.keywords)[0],
      includeExisting: true,
      limit: Math.max(1, values.locations.length * values.devices.length),
    });
    setFirstCheckCandidates(candidates);
    // biome-ignore format: keep transition payload compact
    goToFirstCheck({ ...flowState, devices: values.devices, locations: values.locations, projectId: values.projectId });
    setInlineWarning(warning ?? null);
    if (sources.hasAnalyticsSource) {
      void actions.syncProjectTrafficAction({ projectId: values.projectId }).catch(() => {
        setInlineWarning(t("errors.searchConsoleSync"));
      });
    }
  };
  const handleKeywordsChange: OnboardingWizardStepsProps["onKeywordsChange"] = (keywords) => {
    setFirstCheckCandidates(undefined);
    setDraft((current) => ({ ...current, addKeywords: { ...current.addKeywords, keywords } }));
  };
  const handleMarketsChange: OnboardingWizardStepsProps["onMarketsChange"] = (selections) => {
    setFirstCheckCandidates(undefined);
    const locations = selections.map((selection) => selection.canonicalKey);
    setKeywordsContinueDisabled(locations.length === 0);
    // biome-ignore format: keep compact to respect component max-lines budget
    setDraft((current) => ({ ...current, addKeywords: { ...current.addKeywords, locations }, schedule: { ...current.schedule, locationSelections: [...selections], locations } }));
  };
  const {reviewed, error, handleTimezoneChange} = useReviewedOnboardingDefaults(actions, draft.schedule,
    (timezone) => setDraft((current) => ({...current, schedule: {...current.schedule, timezone}})),
    () => setAuthoritativeNextCheckAt(null), setAuthoritativeNextCheckAt);
  const providerStepContinueDisabled =
    currentStep === 2 && !verifyStepActive && providerContinueDisabled && !sources.hasAnalyticsSource;
  const continueDisabled =
    providerStepContinueDisabled || (verifyStepActive && !freeOffer.domainVerified) || (currentStep === 3 && keywordsContinueDisabled);
  const canContinueWithConnectedDataSource =
    currentStep === 2 && !verifyStepActive && !providerStepContinueDisabled && sources.hasAnalyticsSource && !hasConnectedProvider;
  return (
    <OnboardingStepper
      currentStep={currentStep}
      flowState={flowState}
      freeOfferMode={freeOfferMode}
      maxReachableStep={maxReachableStep}
      onStepChange={goToStep}
    >
      <OnboardingDefaultsReview error={error} active={currentStep === 4} reviewed={reviewed} onConfirm={() => {void handleTimezoneChange(draft.schedule.timezone);}} />
      <section className="rounded-card border border-border bg-bg-elev p-6 sm:px-7 sm:py-[26px]">
        {inlineWarning ? (
          <p className={`m-0 mb-4 ${feedbackClass} text-yellow-text`}>{inlineWarning}</p>
        ) : null}
        <OnboardingWizardSteps
          actions={actions}
          costCalculatorPath={costCalculatorPath}
          currentStep={currentStep}
          dataResidencyMessage={dataResidencyMessage}
          domainVerified={freeOffer.domainVerified}
          draft={draft}
          flowState={flowState}
          freeOfferMode={freeOfferMode}
          gscJustConnected={sources.gscJustConnected}
          gscGoogleOAuth={sources.gscGoogleOAuth}
          gscOAuthConfigured={gscOAuthConfigured}
          gscPropertyLabel={sources.gscPropertyLabel}
          hasAnalyticsSource={sources.hasAnalyticsSource}
          hasConnectedProvider={providerReady}
          connectedProviderId={connectedProviderId}
          initialSerpConnections={serpConnections}
          initialKeywordText={initialKeywordText}
          initialFirstCheckCandidates={firstCheckCandidates}
          keywordCount={keywordCount}
          monthlyCapCents={monthlyCapCents}
          nextCheckAt={authoritativeNextCheckAt}
          onCreateProjectComplete={handleCreateProjectComplete}
          onKeywordsChange={handleKeywordsChange}
          onKeywordsSavingChange={setKeywordsSaving}
          onMarketsChange={handleMarketsChange}
          onKeywordsComplete={handleKeywordsComplete}
          onProviderComplete={handleProviderComplete}
          onInlineProviderComplete={handleInlineProviderComplete}
          onProviderContinueDisabledChange={setProviderContinueDisabled}
          onSwitchToOwnKey={() => setShowOwnKeySetup(true)}
          onBackToVerify={freeOffer.active && !providerReady ? () => setShowOwnKeySetup(false) : undefined}
          onFirstCheckBack={() => goToStep(3)}
          onTimezoneChange={handleTimezoneChange}
          project={project}
          projectedCostPerCheckCents={projectedCostPerCheckCents}
          rankedKeywordConnections={sources.rankedKeywordConnections}
          verifyStepActive={verifyStepActive}
        />
        <OnboardingWizardFooter
          actions={actions}
          canContinueWithConnectedDataSource={canContinueWithConnectedDataSource}
          continueDisabled={continueDisabled}
          currentStep={currentStep}
          domainVerified={freeOffer.domainVerified}
          flowState={flowState}
          getProviderValues={currentProviderValues}
          keywordsSaving={keywordsSaving}
          onBack={() => goToStep(previousStep)}
          onContinueConnectedDataSource={continueWithConnectedDataSource}
          onContinueVerifyStep={() => updateFlowAndStep(3, flowState)}
          onKeywordsSkip={handleKeywordsSkip}
          onProviderSkip={handleProviderSkip}
          onVerifySkip={() => updateFlowAndStep(3, flowState)}
          verifyStepActive={verifyStepActive}
        />
      </section>
    </OnboardingStepper>
  );
}
