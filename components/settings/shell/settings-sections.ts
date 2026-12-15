import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { experimentalModuleKeys } from "@/lib/settings/experimental-modules";
import type { Icon } from "@phosphor-icons/react";
import { ChartBarIcon as ChartBar } from "@phosphor-icons/react/dist/ssr/ChartBar";
import { CodeIcon as Code } from "@phosphor-icons/react/dist/ssr/Code";
import { CreditCardIcon as CreditCard } from "@phosphor-icons/react/dist/ssr/CreditCard";
import { CrosshairIcon as Crosshair } from "@phosphor-icons/react/dist/ssr/Crosshair";
import { DatabaseIcon as Database } from "@phosphor-icons/react/dist/ssr/Database";
import { FlagIcon as Flag } from "@phosphor-icons/react/dist/ssr/Flag";
import { FlaskIcon as Flask } from "@phosphor-icons/react/dist/ssr/Flask";
import { FunnelIcon as Funnel } from "@phosphor-icons/react/dist/ssr/Funnel";
import { PaperPlaneTiltIcon as PaperPlaneTilt } from "@phosphor-icons/react/dist/ssr/PaperPlaneTilt";
import { ShieldWarningIcon as ShieldWarning } from "@phosphor-icons/react/dist/ssr/ShieldWarning";
import { SlidersHorizontalIcon as SlidersHorizontal } from "@phosphor-icons/react/dist/ssr/SlidersHorizontal";
import { TagIcon as Tag } from "@phosphor-icons/react/dist/ssr/Tag";
import { TargetIcon as Target } from "@phosphor-icons/react/dist/ssr/Target";
import { UserPlusIcon as UserPlus } from "@phosphor-icons/react/dist/ssr/UserPlus";
import type { useTranslations } from "next-intl";

export const settingsSections = [
  { icon: SlidersHorizontal, id: "general" },
  { icon: Tag, id: "tags" },
  { icon: Target, id: "context" },
  { icon: Target, id: "business-locations" },
  { icon: Database, id: "data-sources" },
  { icon: Funnel, id: "conversions" },
  { icon: Crosshair, id: "tracking" },
  { icon: Flag, id: "competitors" },
  { icon: PaperPlaneTilt, id: "notifications" },
  { icon: UserPlus, id: "team" },
  { icon: CreditCard, id: "billing" },
  { icon: ChartBar, id: "usage" },
  { icon: Code, id: "developers" },
  { icon: Flask, id: "experimental" },
  { icon: ShieldWarning, id: "advanced" },
] as const satisfies ReadonlyArray<{ icon: Icon; id: string }>;

// Legacy links to project provider usage keep a routable id; it lives on the Integrations page.
export type SettingsSectionId = (typeof settingsSections)[number]["id"] | "provider-usage";

export type SettingsSection = (typeof settingsSections)[number];
export type SettingsShellTranslations = ReturnType<typeof useTranslations<"projectSettingsShell">>;

export const settingsSectionGroups = [
  { id: "project", sections: ["general", "tags", "context", "business-locations"] },
  { id: "measurement", sections: ["data-sources", "conversions", "tracking", "competitors"] },
  { id: "team", sections: ["notifications", "team", "billing", "usage"] },
  {
    id: "administration",
    sections: [
      "developers",
      ...(experimentalModuleKeys.length > 0 ? (["experimental"] as const) : []),
      "advanced",
    ],
  },
] as const satisfies ReadonlyArray<{ id: string; sections: readonly SettingsSectionId[] }>;

export function settingsSectionLabel(t: SettingsShellTranslations, section: SettingsSectionId) {
  switch (section) {
    case "advanced":
      return t("sections.advanced");
    case "billing":
      return t("sections.billing");
    case "business-locations":
      return t("sections.businessLocations");
    case "competitors":
      return t("sections.competitors");
    case "conversions":
      return t("sections.conversions");
    case "context":
      return t("sections.context");
    case "data-sources":
      return t("sections.dataSources");
    case "developers":
      return t("sections.developers");
    case "experimental":
      return t("sections.experimental");
    case "general":
      return t("sections.general");
    case "notifications":
      return t("sections.notifications");
    case "tags":
      return t("sections.tags");
    case "team":
      return t("sections.team");
    case "tracking":
      return t("sections.tracking");
    case "usage":
    case "provider-usage":
      return t("sections.usage");
  }
}

// These are the section anchors rendered by the legacy settings surface. Form-control ids are
// intentionally not routes: no legacy link targets them as a settings destination.
export const legacySettingsHashMap = {
  "#api-keys": "developers",
  "#migration": "advanced",
  "#provider-usage": "provider-usage",
  "#usage-billing": "billing",
} as const satisfies Record<string, SettingsSectionId>;

export function getSettingsSection(id: string): SettingsSection | undefined {
  return settingsSections.find((section) => section.id === id);
}

export function settingsSectionHref(projectRef: ProjectRef, section: SettingsSectionId) {
  if (section === "context") return appPath(projectRef, "context");
  return section === "provider-usage"
    ? appPath(projectRef, "usage")
    : appPath(projectRef, "settings", section);
}

export function resolveLegacySettingsHash(hash: string): SettingsSectionId | undefined {
  return legacySettingsHashMap[hash as keyof typeof legacySettingsHashMap];
}
