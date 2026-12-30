import { ReplaySurface } from "@/components/analytics/ReplaySurface";
import { DateDisplayProvider, DateFormatProvider } from "@/components/dates/DateFormatProvider";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { OnboardingAccountMenu } from "@/components/onboarding/OnboardingAccountMenu";
import { renderCapacityNoticeExtension } from "@/components/shell/AccountNoticeExtension";
import { shellUserEmail } from "@/components/shell/types";
import { BrandLockup } from "@/components/ui/BrandLockup";
import { ThemeSegments } from "@/components/ui/ThemeSegments";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { createIntlTranslator } from "@/i18n/translator.server";
import { appExtensions } from "@/lib/app-extensions";
import { redirectToSetupIfFirstRun } from "@/lib/auth/first-run";
import { requireSession } from "@/lib/auth/session";
import { gravatarUrl } from "@/lib/avatar/gravatar";
import { initials as avatarInitials } from "@/lib/avatar/initials";
import { getResolvedDateFormat } from "@/lib/dates/request";
import { readDemoConfig } from "@/lib/demo/config";
import { isCloud } from "@/lib/deployment/deployment";
import { createNoindexMetadata } from "@/lib/seo/noindex";
import type { Metadata } from "next";
import type { ReactNode } from "react";

async function onboardingRuntime() {
  const runtime = await resolveRegionalDocumentLocale();
  const messages = await loadCoreMessages(runtime.locale, [
    "shared",
    "shell",
    "auth",
    "onboarding",
    "projectIntegrations",
    "projectCostEstimate",
    "projectSettingsTracking",
  ]);
  return { ...runtime, messages, t: createIntlTranslator(runtime.locale, messages, runtime) };
}

export async function generateMetadata(): Promise<Metadata> {
  const runtime = await resolveRegionalDocumentLocale();
  const messages = await loadCoreMessages(runtime.locale, ["onboarding"]);
  const t = createIntlTranslator(runtime.locale, messages, runtime);
  return createNoindexMetadata({
    title: t("onboarding.metadata.title"),
    description: t("onboarding.metadata.description"),
  });
}

type OnboardingLayoutProps = {
  children: ReactNode;
};

export default async function OnboardingLayout({ children }: Readonly<OnboardingLayoutProps>) {
  await redirectToSetupIfFirstRun();
  const session = await requireSession();
  const [runtime, { resolved: dateFormat }] = await Promise.all([
    onboardingRuntime(),
    getResolvedDateFormat(),
  ]);
  await appExtensions.guardAccountSurface(session.user.id);

  const email = shellUserEmail(session.user);
  const initials = avatarInitials(session.user.name ?? "", email);
  const avatarSrc = email ? gravatarUrl(email, 28) : null;
  const isDemo = readDemoConfig().kind !== "disabled";
  const supportWidget =
    isCloud && !isDemo
      ? await appExtensions.renderSupportWidget({
          expiresAt: session.session.expiresAt,
          userId: session.user.id,
        })
      : null;

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={runtime.messages}
      timeZone={runtime.timeZone}
    >
      <DateFormatProvider value={dateFormat}>
        <DateDisplayProvider>
          <main className="flex min-h-dvh flex-col items-center bg-bg px-4 py-6 text-fg sm:px-6 sm:py-10">
            {supportWidget}
            {await renderCapacityNoticeExtension(runtime.locale)}
            <div className="flex w-full max-w-[940px] flex-1 flex-col">
              <header className="flex min-w-0 items-center justify-between gap-3">
                <BrandLockup />
                <OnboardingAccountMenu avatarSrc={avatarSrc} initials={initials} email={email} />
              </header>
              {isDemo ? children : <ReplaySurface kind="onboarding">{children}</ReplaySurface>}
              <div className="mt-auto pt-14">
                <footer className="flex flex-wrap items-center justify-between gap-3 border-border border-t pt-6 text-xs text-fg-muted">
                  <span>{runtime.t("onboarding.layout.copyright")}</span>
                  <ThemeSegments size="sm" />
                </footer>
              </div>
            </div>
          </main>
        </DateDisplayProvider>
      </DateFormatProvider>
    </FeatureMessagesProvider>
  );
}
