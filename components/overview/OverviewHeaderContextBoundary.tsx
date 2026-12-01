import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { OverviewHeaderContext } from "@/components/overview/OverviewHeaderContext";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import type { ComponentProps } from "react";

/** The header slot is rendered beside, not beneath, the dashboard page boundary. */
export async function OverviewHeaderContextBoundary(
  props: ComponentProps<typeof OverviewHeaderContext>,
) {
  const runtime = await resolveRegionalDocumentLocale();
  const messages = await loadCoreMessages(runtime.locale, ["shared", "projectDashboard", "shell"]);
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <OverviewHeaderContext {...props} />
    </FeatureMessagesProvider>
  );
}
