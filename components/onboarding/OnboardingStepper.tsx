"use client";

import { OnboardingWizardVideoAction } from "@/components/onboarding/OnboardingWizardVideoAction";
import {
  buildOnboardingStepHref,
  type OnboardingFlowState,
  type OnboardingStep,
  type OnboardingStepNumber,
  onboardingSteps,
  totalOnboardingSteps,
} from "@/components/onboarding/onboarding-fixtures";
import { Button } from "@/components/ui/Button";
import type { StepDotState } from "@/components/ui/StepDots";
import { cn } from "@/lib/ui/cn";
import { CheckIcon as Check } from "@phosphor-icons/react/dist/csr/Check";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

type OnboardingStepperProps = {
  children: ReactNode;
  currentStep: OnboardingStepNumber;
  flowState?: OnboardingFlowState;
  maxReachableStep?: OnboardingStepNumber;
  onStepChange?: (step: OnboardingStepNumber) => void;
  freeOfferMode?: boolean;
  skipProviderStep?: boolean;
};

function stepAccessibleName(title: string, done: boolean, completed: (title: string) => string) {
  return done ? completed(title) : title;
}

function onboardingNavStepStateClass(state: StepDotState) {
  if (state === "current") return "bg-accent-solid text-accent-on-solid";
  if (state === "past") return "bg-accent-soft text-accent-solid";
  return "border border-border bg-transparent text-fg-muted";
}

export function OnboardingStepper({
  children,
  currentStep,
  flowState,
  maxReachableStep = currentStep,
  onStepChange,
  freeOfferMode = false,
  skipProviderStep = false,
}: Readonly<OnboardingStepperProps>) {
  const t = useTranslations("onboarding");
  const isVerifyFlow = freeOfferMode || skipProviderStep;
  const allSteps = onboardingSteps(t);
  const steps = isVerifyFlow
    ? allSteps.map((step) => {
        if (step.n === 2) {
          return {
            ...step,
            title: t("steps.verifyDomain.title"),
            desc: t("steps.verifyDomain.description"),
            optional: true,
          };
        }
        if (step.n === 4) {
          return {
            ...step,
            title: t("steps.verifyAndRun.title"),
            desc: t("steps.verifyAndRun.description"),
          };
        }
        return step;
      })
    : allSteps;
  const totalSteps = totalOnboardingSteps;
  const displayStepNumber = currentStep;
  const progress = (displayStepNumber / totalSteps) * 100;
  const visibleIndex = Math.max(
    0,
    steps.findIndex((step) => step.n === currentStep),
  );
  const activeStep = steps[visibleIndex] ?? steps[0];

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between" data-testid="onboarding-step-header">
        <span className="text-xs text-fg-muted tabular-nums">
          {t("stepper.stepCount", {
            currentStep: displayStepNumber,
            totalSteps,
          })}
        </span>
        {isVerifyFlow && currentStep === 4 ? null : (
          <OnboardingWizardVideoAction currentStep={currentStep} />
        )}
      </div>
      <div
        aria-label={t("stepper.progress")}
        aria-valuemax={totalSteps}
        aria-valuemin={1}
        aria-valuenow={displayStepNumber}
        className="mt-2 h-[5px] overflow-hidden rounded-control bg-bg-sunken"
        role="progressbar"
      >
        <div
          className="h-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[248px_minmax(0,1fr)]">
        <div className="lg:hidden">
          <h2 className="m-0 text-lg font-semibold tracking-[-0.4px]">{activeStep.title}</h2>
        </div>
        <nav aria-label={t("stepper.steps")} className="hidden flex-col gap-2 lg:flex">
          {steps.map((step) => (
            <StepRailItem
              currentStep={currentStep}
              displayNumber={step.n}
              flowState={flowState}
              key={step.n}
              maxReachableStep={maxReachableStep}
              onStepChange={onStepChange}
              step={step}
              completed={(title) => t("stepper.completed", { title })}
            />
          ))}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

function StepRailItem({
  currentStep,
  displayNumber,
  flowState,
  maxReachableStep,
  onStepChange,
  step,
  completed,
}: Readonly<{
  currentStep: OnboardingStepNumber;
  displayNumber: number;
  flowState?: OnboardingFlowState;
  maxReachableStep: OnboardingStepNumber;
  onStepChange?: (step: OnboardingStepNumber) => void;
  step: OnboardingStep;
  completed: (title: string) => string;
}>) {
  // Forward rail jumps skip the current step's Continue / Skip, including
  // required ones. Only completed steps (and the current one) stay clickable.
  const locked = step.n > currentStep || step.n > maxReachableStep;
  const done = !locked && currentStep > step.n;
  const active = currentStep === step.n;
  const state: StepDotState = done ? "past" : active ? "current" : "upcoming";

  const className = cn(
    "flex w-full items-center gap-3 rounded-control border-0 bg-transparent px-0 py-[11px] text-left",
    locked ? "cursor-default" : "cursor-pointer",
  );
  const content = (
    <>
      <span
        className={cn(
          "grid h-[30px] w-[30px] shrink-0 place-items-center rounded-control text-[15px]",
          onboardingNavStepStateClass(state),
        )}
        data-step-dot-state={state}
      >
        {done ? (
          <Check aria-hidden size={15} weight="regular" />
        ) : (
          <span aria-hidden className="text-[12px] font-semibold tabular-nums">
            {displayNumber}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span
          className={cn(
            "block text-[13px] leading-tight",
            active ? "font-semibold text-fg" : "font-medium text-fg-muted",
            done && !active && "text-fg-muted",
          )}
        >
          {step.title}
        </span>
        <span className="block text-[10px] font-normal leading-snug text-fg-muted">
          {step.desc}
        </span>
      </span>
    </>
  );

  return (
    <StepRailNavigation
      accessibleName={stepAccessibleName(step.title, done, completed)}
      active={active}
      className={className}
      content={content}
      flowState={flowState}
      locked={locked}
      onStepChange={onStepChange}
      step={step}
    />
  );
}

function StepRailNavigation({
  accessibleName,
  active,
  className,
  content,
  flowState,
  locked,
  onStepChange,
  step,
}: Readonly<{
  accessibleName: string;
  active: boolean;
  className: string;
  content: ReactNode;
  flowState?: OnboardingFlowState;
  locked: boolean;
  onStepChange?: (step: OnboardingStepNumber) => void;
  step: OnboardingStep;
}>) {
  if (onStepChange) {
    return (
      <Button
        aria-current={active ? "step" : undefined}
        aria-disabled={locked ? "true" : undefined}
        aria-label={accessibleName}
        className={className}
        disabled={locked}
        onClick={locked ? undefined : () => onStepChange(step.n)}
        size="xs"
        style={{
          justifyContent: "flex-start",
          minHeight: 0,
          padding: "11px 0",
          textAlign: "left",
          "--control-background-color": "transparent",
          "--control-hover-background-color": "transparent",
          "--control-disabled-background-color": "transparent",
          "--control-disabled-border": "none",
          "--control-disabled-color": "inherit",
        }}
        type="button"
        variant="ghost"
      >
        {content}
      </Button>
    );
  }
  if (locked)
    return (
      <span
        aria-current={active ? "step" : undefined}
        aria-disabled="true"
        aria-label={accessibleName}
        className={className}
      >
        {content}
      </span>
    );
  return (
    <Link
      aria-current={active ? "step" : undefined}
      aria-label={accessibleName}
      className={className}
      href={buildOnboardingStepHref(step.n, flowState)}
    >
      {content}
    </Link>
  );
}
