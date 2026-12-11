import "server-only";

// The worker's Node loader (lib/temporal/loader.mjs) treats `.server` in a relative specifier as
// a file extension, so this import goes through the alias it resolves.
import { readMessageCatalog } from "@/i18n/catalog-files.server";
import { mergeMessageCatalogs } from "./catalog-contract";
import type { CoreFragmentFile } from "./catalog-fragments/contract";
import { type ActiveLocale, assertActiveLocale } from "./config";
import type { CoreMessages } from "./core-messages.generated";

export const coreNamespaces = [
  "assistant",
  "resourceCapacity",
  "projectAiResearch",
  "projectAiTracking",
  "projectSiteAudit",
  "agentWorkspace",
  "challengeReport",
  "account",
  "auth",
  "cloudImport",
  "emailPreferences",
  "instanceAdmin",
  "invite",
  "onboarding",
  "projectMarkets",
  "projectPages",
  "projectSettingsAdvanced",
  "projectSettingsConversions",
  "projectSettingsDevelopers",
  "projectSettingsExperimental",
  "projectSettingsGeneral",
  "projectSettingsMigration",
  "projectSettingsNotifications",
  "projectSettingsShell",
  "projectSettingsTags",
  "projectSettingsTeam",
  "projectSettingsTracking",
  "projectSettingsUsage",
  "projectUsageCosts",
  "projectAudit",
  "projectDashboard",
  "projectRuns",
  "projectBacklinks",
  "projectCompetitors",
  "projectDomainOverview",
  "projectTimeline",
  "projectRankTracker",
  "projectAlerts",
  "projectIntegrations",
  "projectGettingStarted",
  "projectCostEstimate",
  "projectInstall",
  "projectResearch",
  "researchHistory",
  "projectSearchInsights",
  "setup",
  "shell",
  "shared",
] as const;
export type CoreNamespace = (typeof coreNamespaces)[number];

// Every active locale ships the same fragment file names, so the namespace registry is declared
// once and each locale reads `messages/core/<locale>/<fragment>.json` from disk.
const coreNamespaceFragments = {
  assistant: ["assistant"],
  resourceCapacity: ["resource-capacity"],
  projectAiResearch: ["project-ai-research"],
  projectAiTracking: ["project-ai-tracking"],
  projectSiteAudit: ["project-site-audit"],
  agentWorkspace: ["agent-workspace"],
  challengeReport: ["challenge-report"],
  account: ["account", "account-preferences"],
  auth: ["auth"],
  cloudImport: ["cloud-import"],
  emailPreferences: ["email-preferences"],
  instanceAdmin: ["instance-admin"],
  invite: ["invite"],
  onboarding: ["onboarding"],
  projectMarkets: ["project-markets"],
  projectPages: ["project-pages"],
  projectSettingsAdvanced: ["project-settings-advanced"],
  projectSettingsConversions: ["project-settings-conversions"],
  projectSettingsDevelopers: ["project-settings-developers"],
  projectSettingsExperimental: ["project-settings-experimental"],
  projectSettingsGeneral: ["project-settings-general"],
  projectSettingsMigration: ["project-settings-migration"],
  projectSettingsNotifications: ["project-settings-notifications"],
  projectSettingsShell: ["project-settings-shell"],
  projectSettingsTags: ["project-settings-tags"],
  projectSettingsTeam: ["project-settings-team"],
  projectSettingsTracking: ["project-settings-tracking"],
  projectSettingsUsage: ["project-settings-usage"],
  projectUsageCosts: ["project-usage-costs"],
  projectAudit: ["project-audit"],
  projectDashboard: ["project-dashboard"],
  projectRuns: ["project-runs", "project-runs-rank-runs", "project-runs-schedules"],
  projectBacklinks: ["project-backlinks"],
  projectCompetitors: ["project-competitors"],
  projectDomainOverview: ["project-domain-overview"],
  projectTimeline: ["project-timeline"],
  projectRankTracker: [
    "project-rank-tracker",
    "project-rank-tracker-keyword-import",
    "project-rank-tracker-keyword-detail",
  ],
  projectAlerts: ["project-alerts"],
  projectIntegrations: ["project-integrations"],
  projectGettingStarted: ["project-getting-started"],
  projectCostEstimate: ["project-cost-estimate"],
  projectInstall: ["project-install"],
  projectResearch: ["project-research"],
  researchHistory: ["research-history"],
  projectSearchInsights: ["project-search-insights"],
  setup: ["setup"],
  shell: ["shell"],
  shared: ["shared"],
} as const satisfies Record<CoreNamespace, readonly CoreFragmentFile[]>;

async function loadCoreNamespace<Namespace extends CoreNamespace>(
  locale: ActiveLocale,
  namespace: Namespace,
): Promise<Pick<CoreMessages, Namespace>> {
  const fragments = await Promise.all(
    coreNamespaceFragments[namespace].map((fragment) =>
      readMessageCatalog(`core/${locale}/${fragment}.json`),
    ),
  );
  // The catalog checker generates CoreMessages from these same JSON fragments.
  return mergeMessageCatalogs(...fragments) as Pick<CoreMessages, Namespace>;
}

/** Loads only the client namespaces requested by the current feature boundary. */
export async function loadCoreMessages<const Namespaces extends readonly CoreNamespace[]>(
  locale: string,
  namespaces: Namespaces,
): Promise<Pick<CoreMessages, Namespaces[number]>> {
  const selectedLocale = assertActiveLocale(locale);
  const messages = await Promise.all(
    namespaces.map((namespace) => loadCoreNamespace(selectedLocale, namespace)),
  );
  return mergeMessageCatalogs(...messages) as Pick<CoreMessages, Namespaces[number]>;
}
