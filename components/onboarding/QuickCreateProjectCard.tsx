"use client";

import { useFirstCheckOffer } from "@/components/onboarding/first-check-offer-context";
import { OnboardingProjectOptions } from "@/components/onboarding/OnboardingProjectOptions";
import { onboardingFormId } from "@/components/onboarding/onboarding-form-utils";
import { StepCreateProject } from "@/components/onboarding/steps/StepCreateProject";
import { Button } from "@/components/ui/Button";
import type {
  CreateOnboardingProjectResult,
  OnboardingProjectIdentity,
} from "@/lib/onboarding/project-update-result";
import type { OnboardingWebsiteInput, WebsiteProjectIdentity } from "@/lib/onboarding/website";
import { appPath } from "@/lib/routing/app-path";
import { ArrowRightIcon as ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { SparkleIcon as Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

export type QuickCreateProjectCardProps = {
  challenge?: boolean;
  createProjectAction: (
    input: OnboardingWebsiteInput & { timezone?: string },
  ) => Promise<CreateOnboardingProjectResult>;
  dataResidencyMessage: string;
  deriveWebsiteAction: (input: OnboardingWebsiteInput) => Promise<WebsiteProjectIdentity>;
  existingProjectCount: number;
  initialWebsite?: string;
  installSampleDataAction?: () => Promise<{ destination: string }>;
};

export function QuickCreateProjectCard({
  challenge = false,
  createProjectAction,
  dataResidencyMessage,
  deriveWebsiteAction,
  existingProjectCount,
  initialWebsite,
  installSampleDataAction,
}: Readonly<QuickCreateProjectCardProps>) {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const freeOffer = useFirstCheckOffer();

  function handleComplete(_values: OnboardingWebsiteInput, project: OnboardingProjectIdentity) {
    if (challenge) {
      router.push(`${appPath(project.publicId, "pages")}#seo-challenge`);
      return;
    }
    if (existingProjectCount === 0) {
      router.push(appPath(project.publicId, "getting-started"));
      return;
    }
    router.push("/app/projects");
  }

  return (
    <section
      className="mt-6 rounded-card border border-border bg-bg-elev p-6 sm:px-7 sm:py-[26px]"
      data-testid="quick-create-project-card"
    >
      <StepCreateProject
        createProjectAction={createProjectAction}
        dataResidencyMessage={dataResidencyMessage}
        defaultValues={{ website: initialWebsite ?? "" }}
        deriveWebsiteAction={deriveWebsiteAction}
        onComplete={handleComplete}
        showFreeCheckHint={false}
      />

      {freeOffer.active && !challenge ? (
        <p
          className="m-0 mt-4 flex items-start gap-2 rounded-card border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-accent-text"
          data-testid="quick-create-free-check-note"
        >
          <Sparkle aria-hidden className="mt-0.5 shrink-0" size={14} weight="regular" />
          <span>{t("quickCreate.freeCheckNote")}</span>
        </p>
      ) : null}

      <footer className="-mx-6 mt-7 flex items-center justify-between gap-3 border-t border-border px-6 pt-5 sm:-mx-7 sm:px-7">
        <OnboardingProjectOptions action={installSampleDataAction} />
        <Button
          endIcon={<ArrowRight aria-hidden size={15} weight="regular" />}
          form={onboardingFormId}
          size="lg"
          type="submit"
          variant="primary"
        >
          {t("quickCreate.submit")}
        </Button>
      </footer>
    </section>
  );
}
