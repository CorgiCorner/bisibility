import { AlertsSetupEmpty } from "@/components/alerts/AlertsEmptyStates";
import { AlertsPageContent } from "@/components/alerts/AlertsPageContent";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { PageContent } from "@/components/shell/PageContent";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { deleteAlertRule, deleteWebhookEndpoint, testWebhookEndpoint } from "@/lib/actions/alerts";
import { alertTemplates } from "@/lib/alerts/alert-data";
import { ANY_TRACKED_COMPETITOR } from "@/lib/alerts/schema";
import { getAlertFeedStats } from "@/lib/api/alert-list";
import { canProjectAction, canReadProjectAudit } from "@/lib/auth/capabilities";
import {
  createAlertRule,
  setAlertRuleEnabled,
  updateAlertRule,
  upsertWebhookEndpoint,
} from "@/lib/capacity/client-actions";
import { gscInstallUrl } from "@/lib/providers/analytics/gsc-install-url";
import { resolveProjectAccess } from "@/lib/queries/_auth";
import { getAlertsView } from "@/lib/queries/alerts";
import { isProviderConnected } from "@/lib/queries/integrations";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { appPath } from "@/lib/routing/app-path";
import { notFound } from "next/navigation";

const alertActions = {
  createAlertRuleAction: createAlertRule,
  deleteAlertRuleAction: deleteAlertRule,
  deleteWebhookEndpointAction: deleteWebhookEndpoint,
  setAlertRuleEnabledAction: setAlertRuleEnabled,
  testWebhookEndpointAction: testWebhookEndpoint,
  upsertWebhookEndpointAction: upsertWebhookEndpoint,
  updateAlertRuleAction: updateAlertRule,
};

type AlertsPageProps = {
  params: Promise<{ project: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AlertsPage({ params, searchParams }: Readonly<AlertsPageProps>) {
  const [{ project }, runtime] = await Promise.all([params, resolveRegionalDocumentLocale()]);
  const messages = await loadCoreMessages(runtime.locale, ["shared", "projectAlerts"]);
  const feedSearchParams = await searchParams;
  const access = await resolveProjectAccess(project);
  const workspaces = await listWorkspaces();
  const active = workspaces.find((workspace) => workspace.id === access.publicId);
  if (!active) {
    notFound();
  }

  const [view, feedStats, gscConnected] = await Promise.all([
    feedSearchParams ? getAlertsView(active.id, feedSearchParams) : getAlertsView(active.id),
    getAlertFeedStats(access.projectId),
    isProviderConnected(active.id, "gsc"),
  ]);
  const canCreateKeyword = canProjectAction(active.role, "create", "keyword");
  const rawNewRule = Array.isArray(feedSearchParams?.newRule)
    ? feedSearchParams?.newRule[0]
    : feedSearchParams?.newRule;
  const rawCompetitor = Array.isArray(feedSearchParams?.competitor)
    ? feedSearchParams?.competitor[0]
    : feedSearchParams?.competitor;
  const initialNewRule =
    rawNewRule === "competitor_overtake"
      ? {
          competitorDomain: rawCompetitor?.trim() || ANY_TRACKED_COMPETITOR,
          conditionType: "competitor_overtake" as const,
        }
      : null;

  if (
    active.keywordCount === 0 &&
    !(view.targets.aiSearchRulesEnabled && view.targets.aiSearchProperties?.length) &&
    view.rules.length === 0 &&
    feedStats.totalCount === 0
  ) {
    return (
      <FeatureMessagesProvider
        locale={runtime.locale}
        messages={messages}
        timeZone={runtime.timeZone}
      >
        <PageContent>
          <AlertsSetupEmpty canCreateKeyword={canCreateKeyword} projectRef={access.publicId} />
        </PageContent>
      </FeatureMessagesProvider>
    );
  }

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <PageContent className="flex flex-col gap-5">
        <AlertsPageContent
          actions={alertActions}
          alerts={view.alerts}
          canCreate={canProjectAction(active.role, "create", "alert_rule")}
          canDelete={canProjectAction(active.role, "delete", "alert_rule")}
          canManage={canProjectAction(active.role, "manage", "webhook_endpoint")}
          canReadAudit={canReadProjectAudit(active.role)}
          canUpdate={canProjectAction(active.role, "update", "alert_rule")}
          facetOptions={view.facetOptions}
          facets={view.facets}
          firedInWindowCount={feedStats.firedInWindowCount}
          gscConnected={gscConnected}
          gscInstallHref={gscInstallUrl(active.publicId, appPath(active.publicId, "alerts"))}
          hasTrackedKeywords={active.keywordCount > 0}
          initialNewRule={initialNewRule}
          projectDomain={view.project.domain}
          projectId={view.project.id}
          projectName={view.project.name}
          unacknowledgedCount={feedStats.unacknowledgedCount}
          snoozedAlertIds={feedStats.snoozedAlertIds}
          projectRef={access.publicId}
          rules={view.rules}
          snoozedInWindowCount={feedStats.snoozedInWindowCount}
          targets={view.targets}
          templates={alertTemplates}
        />
      </PageContent>
    </FeatureMessagesProvider>
  );
}
