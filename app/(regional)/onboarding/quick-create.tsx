import { OnboardingEntryAnalytics } from "@/components/analytics/OnboardingEntryAnalytics";
import { renderFirstResultOnboarding } from "@/components/onboarding/FirstCheckOfferExtension";
import { OnboardingPageHeading } from "@/components/onboarding/OnboardingPageHeading";
import { OnboardingProjectOptions } from "@/components/onboarding/OnboardingProjectOptions";
import { QuickCreateProjectCard } from "@/components/onboarding/QuickCreateProjectCard";
import type { AppLocale } from "@/i18n/config";
import { installSampleData } from "@/lib/actions/sample-data";
import { getInstanceAdminSession } from "@/lib/auth/instance-admin";
import { getQuerySession } from "@/lib/queries/_auth";
import { deriveOnboardingWebsite, saveOnboardingMarkets } from "./actions";
import { createOnboardingProject } from "./capacity-actions";
import { renderOnboardingDataSourceExtension } from "./onboarding-data-source";
import { updateOnboardingProject } from "./update-project";

export async function renderQuickCreateOnboarding(input: {
  backLabel: string;
  challenge: boolean;
  dataResidencyMessage: string;
  description: string;
  existingProjectCount: number;
  initialWebsite?: string;
  locale: AppLocale;
  resultProjectRef?: string;
  title: string;
}) {
  const [session, adminSession] = await Promise.all([
    getQuerySession().catch(() => null),
    getInstanceAdminSession(),
  ]);
  const installSampleDataAction = adminSession ? installSampleData : undefined;
  const backLink =
    input.existingProjectCount > 0 ? { href: "/app/projects", label: input.backLabel } : undefined;
  const plainForm = (
    <>
      <OnboardingPageHeading
        backLink={backLink}
        title={input.title}
        description={input.description}
      />
      <OnboardingEntryAnalytics />
      <QuickCreateProjectCard
        challenge={input.challenge}
        createProjectAction={createOnboardingProject}
        dataResidencyMessage={input.dataResidencyMessage}
        deriveWebsiteAction={deriveOnboardingWebsite}
        existingProjectCount={input.existingProjectCount}
        initialWebsite={input.initialWebsite}
        installSampleDataAction={installSampleDataAction}
      />
    </>
  );
  const actorId = session?.user.id ?? null;
  const content = input.challenge
    ? plainForm
    : await renderFirstResultOnboarding(
        {
          actorId,
          backLink,
          createProjectAction: createOnboardingProject,
          dataResidencyMessage: input.dataResidencyMessage,
          initialWebsite: input.initialWebsite,
          locale: input.locale,
          options: <OnboardingProjectOptions action={installSampleDataAction} inline />,
          resultProjectRef: input.resultProjectRef,
          saveMarketsAction: saveOnboardingMarkets,
          updateProjectAction: updateOnboardingProject,
        },
        plainForm,
      );
  return renderOnboardingDataSourceExtension(content, null, {
    actorId,
    locale: input.locale,
    providerConnected: false,
  });
}
