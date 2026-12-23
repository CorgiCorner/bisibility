"use client";

import { ExternalLink } from "@/components/ui/ExternalLink";
import type { IntegrationProviderData } from "@/lib/integrations/types";
import { useTranslations } from "next-intl";

const GET_KEY_URL = "https://developers.google.com/speed/docs/insights/v5/get-started";

/** Says whether a key is needed at all, and where Google issues one. */
export function PageSpeedKeyHelp({
  provider,
}: Readonly<{ provider: Pick<IntegrationProviderData, "included"> }>) {
  const t = useTranslations("projectIntegrations.drawer");
  return (
    <div className="flex flex-col items-start gap-1 text-xs leading-5 text-fg-muted">
      {provider.included ? <p className="m-0">{t("pagespeedIncludedHelp")}</p> : null}
      <ExternalLink className="font-medium text-accent-text hover:underline" href={GET_KEY_URL}>
        {t("pagespeedGetKey")}
      </ExternalLink>
    </div>
  );
}
