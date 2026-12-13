"use client";

import type { OAuthScope } from "@/components/integrations/provider-auth";
import { IdChip } from "@/components/ui/IdChip";
import type { GooglePropertyOption } from "@/lib/integrations/types";
import { useTranslations } from "next-intl";

type OAuthTranslations = ReturnType<typeof useTranslations<"projectIntegrations.oauth">>;

function googlePropertyKindLabel(kind: GooglePropertyOption["kind"], t: OAuthTranslations) {
  switch (kind) {
    case "domain":
      return t("domainProperty");
    case "url-prefix":
      return t("urlPrefixProperty");
    case "platform":
      return t("platformProperty");
    case "ga4":
      return "GA4";
  }
}

const PROPERTY_BADGES = { domain: "DOMAIN", ga4: "GA4", "url-prefix": "URL PREFIX" } as const;

export function googlePropertyBadge(kind: GooglePropertyOption["kind"], t: OAuthTranslations) {
  return kind === "platform" ? t("platformProperty") : PROPERTY_BADGES[kind];
}

export function GooglePropertyDetails({ property }: Readonly<{ property: GooglePropertyOption }>) {
  const t = useTranslations("projectIntegrations.oauth");
  return (
    <p className="m-0 mt-1.5 text-[11.5px] leading-5 text-fg-muted">
      {property.kind === "ga4" ? (
        <span className="inline-flex items-center gap-1.5">
          {t("propertyId")}{" "}
          <IdChip copyLabel={t("copyPropertyId")} size="xs" value={property.value} />
        </span>
      ) : (
        `${permissionLabel(property.permissionLevel, t)} · ${googlePropertyKindLabel(property.kind, t)}`
      )}
    </p>
  );
}

export function permissionLabel(
  permissionLevel: string,
  t?: ReturnType<typeof useTranslations<"projectIntegrations.oauth">>,
) {
  if (permissionLevel === "siteOwner") return t?.("permissionOwner") ?? permissionLevel;
  if (permissionLevel === "siteFullUser") return t?.("permissionFull") ?? permissionLevel;
  if (permissionLevel === "siteRestrictedUser")
    return t?.("permissionRestricted") ?? permissionLevel;
  return permissionLevel;
}

function scopeLabel(
  scope: OAuthScope | string,
  t: ReturnType<typeof useTranslations<"projectIntegrations.oauth">>,
) {
  if (scope === "analytics_readonly") return t("scopeAnalyticsReadonly");
  if (scope === "search_console_readonly") return t("scopeSearchConsoleReadonly");
  if (scope === "account_identity") return t("scopeAccountIdentity");
  return scope;
}

export function GoogleScopes({
  granted,
  scopes,
}: Readonly<{ granted: boolean; scopes: readonly (OAuthScope | string)[] }>) {
  const t = useTranslations("projectIntegrations.oauth");
  return (
    <div className="text-[10.5px] leading-[1.6] text-fg-muted">
      <span className="block">
        {t("access", { state: granted ? t("accessGranted") : t("accessRequested") })}
      </span>
      {scopes.map((scope) => (
        <span className="block" key={scope}>
          · {scopeLabel(scope, t)}
        </span>
      ))}
    </div>
  );
}
