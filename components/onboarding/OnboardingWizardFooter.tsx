"use client";

import { track } from "@/lib/analytics/client";
import { useTranslations } from "next-intl";
import { OnboardingNav } from "./OnboardingNav";
import { OnboardingProjectOptions } from "./OnboardingProjectOptions";
import { OnboardingWizardSkipAction } from "./OnboardingWizardSkipAction";
import type { OnboardingFlowState, OnboardingStepNumber } from "./onboarding-fixtures";
import type { OnboardingWizardActions } from "./onboarding-wizard-actions";
import { OnboardingStepSkip } from "./steps/OnboardingStepSkip";
import type { OnboardingConnectProviderInput } from "./steps/StepConnectProvider.fields";

type OnboardingWizardFooterProps = {
  actions: OnboardingWizardActions;
  canContinueWithConnectedDataSource: boolean;
  continueDisabled: boolean;
  currentStep: OnboardingStepNumber;
  domainVerified: boolean;
  flowState: OnboardingFlowState;
  getProviderValues: () => OnboardingConnectProviderInput;
  keywordsSaving: boolean;
  onBack: () => void;
  onContinueConnectedDataSource: () => void;
  onContinueVerifyStep: () => void;
  onKeywordsSkip: () => void;
  onProviderSkip: (values: OnboardingConnectProviderInput) => void;
  onVerifySkip: () => void;
  verifyStepActive: boolean;
};

export function OnboardingWizardFooter({
  actions,
  canContinueWithConnectedDataSource,
  continueDisabled,
  currentStep,
  domainVerified,
  flowState,
  getProviderValues,
  keywordsSaving,
  onBack,
  onContinueConnectedDataSource,
  onContinueVerifyStep,
  onKeywordsSkip,
  onProviderSkip,
  onVerifySkip,
  verifyStepActive,
}: Readonly<OnboardingWizardFooterProps>) {
  const t = useTranslations("onboarding");

  if (currentStep === 4) return null;

  const secondaryAction = verifyStepActive ? (
    domainVerified ? null : (
      <OnboardingStepSkip
        ariaLabel={t("verifyDomain.skipForNow")}
        className="shrink-0"
        onClick={() => {
          track("onboarding_step_skipped", { reason: null, step: "verify_domain" });
          onVerifySkip();
        }}
      >
        {t("verifyDomain.skipForNow")}
      </OnboardingStepSkip>
    )
  ) : (
    <OnboardingWizardSkipAction
      currentStep={currentStep}
      flowState={flowState}
      getProviderValues={getProviderValues}
      onKeywordsSkip={onKeywordsSkip}
      onProviderSkip={onProviderSkip}
    />
  );

  return (
    <OnboardingNav
      busy={keywordsSaving}
      continueDisabled={continueDisabled}
      continueLabel={keywordsSaving ? t("navigation.savingKeywords") : t("navigation.continue")}
      currentStep={currentStep}
      flowState={flowState}
      leadingAction={
        currentStep === 1 ? (
          <OnboardingProjectOptions action={actions.installSampleDataAction} />
        ) : undefined
      }
      onBack={currentStep === 1 ? undefined : onBack}
      onContinue={
        verifyStepActive
          ? onContinueVerifyStep
          : canContinueWithConnectedDataSource
            ? onContinueConnectedDataSource
            : undefined
      }
      secondaryAction={secondaryAction}
    />
  );
}
