import { OnboardingEntryAnalytics } from "@/components/analytics/OnboardingEntryAnalytics";
import { OnboardingPageHeading } from "@/components/onboarding/OnboardingPageHeading";
import { QuickCreateProjectCard } from "@/components/onboarding/QuickCreateProjectCard";
import type { AppLocale } from "@/i18n/config";
import { installSampleData } from "@/lib/actions/sample-data";
import { getInstanceAdminSession } from "@/lib/auth/instance-admin";
import { getQuerySession } from "@/lib/queries/_auth";
import { deriveOnboardingWebsite } from "./actions";
import { createOnboardingProject } from "./capacity-actions";
import { renderOnboardingDataSourceExtension } from "./onboarding-data-source";

export async function renderQuickCreateOnboarding(input: {
  backLabel: string;
  challenge: boolean;
  dataResidencyMessage: string;
  description: string;
  existingProjectCount: number;
  initialWebsite?: string;
  locale: AppLocale;
  title: string;
}) {
  const [session, adminSession] = await Promise.all([
    getQuerySession().catch(() => null),
    getInstanceAdminSession(),
  ]);
  return renderOnboardingDataSourceExtension(
    <>
      <OnboardingPageHeading
        backLink={
          input.existingProjectCount > 0
            ? { href: "/app/projects", label: input.backLabel }
            : undefined
        }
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
        installSampleDataAction={adminSession ? installSampleData : undefined}
      />
    </>,
    null,
    {
      actorId: session?.user.id ?? null,
      locale: input.locale,
      providerConnected: false,
    },
  );
}
