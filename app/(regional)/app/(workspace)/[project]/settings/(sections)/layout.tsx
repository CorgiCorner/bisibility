import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { SettingsLoadingUsageProvider } from "@/components/settings/shell/SettingsLoadingUsageContext";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { deploymentMode } from "@/lib/deployment/deployment";
import type { ReactNode } from "react";

type SettingsSectionsLayoutProps = {
  children: ReactNode;
};

/** The settings shell owns navigation and search copy shared by every settings section. */
export default async function SettingsSectionsLayout({
  children,
}: Readonly<SettingsSectionsLayoutProps>) {
  const runtime = await resolveRegionalDocumentLocale();
  const messages = await loadCoreMessages(runtime.locale, ["shared", "projectSettingsShell"]);

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <SettingsLoadingUsageProvider showUsage={deploymentMode() === "cloud"}>
        {children}
      </SettingsLoadingUsageProvider>
    </FeatureMessagesProvider>
  );
}
