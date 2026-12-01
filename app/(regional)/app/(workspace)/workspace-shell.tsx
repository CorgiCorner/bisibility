import { AchievementHeader } from "@/components/achievements/AchievementHeader";
import {
  AssistantContentReserve,
  AssistantProvider,
  AssistantTrigger,
} from "@/components/assistant/AssistantProvider";
import {
  HeaderProviderSpendData,
  HeaderProviderSpendSkeleton,
} from "@/components/cost-estimate/HeaderProviderSpendData";
import { SessionSpendProvider } from "@/components/cost-estimate/SessionSpendProvider";
import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { renderAccountNoticeExtension } from "@/components/shell/AccountNoticeExtension";
import { ActivationLinkProvider } from "@/components/shell/ActivationLink";
import { AppFooter } from "@/components/shell/AppFooter";
import { AppHeader } from "@/components/shell/AppHeader";
import { AppRealtimeProvider } from "@/components/shell/AppRealtimeProvider";
import { AppThemeRoot } from "@/components/shell/AppThemeRoot";
import { CommandPaletteProvider } from "@/components/shell/CommandPalette";
import { DemoBanner } from "@/components/shell/DemoBanner";
import { HeaderContextLoading } from "@/components/shell/HeaderContextLoading";
import { InstanceAnnouncementBanner } from "@/components/shell/InstanceAnnouncementBanner";
import { renderPlanStatusExtension } from "@/components/shell/PlanStatusExtension";
import { ProjectWriteModeBanner } from "@/components/shell/ProjectWriteModeNotices";
import { ProjectWriteModeProvider } from "@/components/shell/ProjectWriteModeProvider";
import { Sidebar } from "@/components/shell/Sidebar";
import { workspaceShellGrid } from "@/components/shell/workspace-shell-layout";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { resolveRegionalDocumentLocale } from "@/i18n/document-locale.server";
import { createIntlTranslator } from "@/i18n/translator.server";
import { appExtensions } from "@/lib/app-extensions";
import { appVersion } from "@/lib/app-version";
import { canProjectAction } from "@/lib/auth/capabilities";
import { getInstanceAdminSession } from "@/lib/auth/instance-admin";
import { gravatarUrl } from "@/lib/avatar/gravatar";
import { readDemoConfig } from "@/lib/demo/config";
import { loadConfiguredDemoActor } from "@/lib/demo/identity";
import { demoSnapshotCapturedAt } from "@/lib/demo/snapshot";
import { isCloud } from "@/lib/deployment/deployment";
import { workspaceRoleLine } from "@/lib/format/workspace-role-line";
import {
  isSetupAcknowledgedAt,
  loadSetupAcknowledgedAt,
} from "@/lib/getting-started/setup-acknowledgement";
import { resolveSetupProgress } from "@/lib/getting-started/setup-steps";
import { listEnabledInstanceAnnouncements } from "@/lib/instance-announcements/store";
import { getWorkerLivenessDetails } from "@/lib/ops/liveness";
import { compareWorkerTemporalIdentity } from "@/lib/ops/worker-temporal-identity";
import { getQuerySession } from "@/lib/queries/_auth";
import { getExperimentalModules } from "@/lib/queries/experimental-modules";
import { optionalShellRead } from "@/lib/queries/optional-shell-read";
import { readActorReachedProjectLimit } from "@/lib/queries/project-limit";
import { listProjectMarketOptions } from "@/lib/queries/project-markets";
import { loadSetupContext } from "@/lib/queries/setup-context";
import { listWorkspaces } from "@/lib/queries/workspaces";
import { temporalDeploymentConfig } from "@/lib/temporal/deployment-config";
import { normalizeThemePreference, serverThemeMode } from "@/lib/theme/browser-theme";
import { isSidebarCollapsed } from "@/lib/ui/sidebar-collapsed";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";

type WorkspaceShellProps = {
  activeProjectId: string;
  children: ReactNode;
  /**
   * The header context slot, already rendered. The shell neither fetches nor resolves it: the
   * project layout hands down a parallel route that is matched against the URL, and the account
   * layout mounts this same shell for three routes that have no context and hands down nothing.
   */
  context?: ReactNode;
  projectRef: string;
};

export async function WorkspaceShell({
  children,
  context,
  projectRef,
}: Readonly<WorkspaceShellProps>) {
  const session = await getQuerySession();
  const demo = readDemoConfig();
  const isDemo = demo.kind !== "disabled";
  const demoActor = isDemo ? await loadConfiguredDemoActor(session.user.id) : null;
  if (isDemo && !demoActor) notFound();
  const demoCapturedAt = demo.kind === "legacy-read-only" ? await demoSnapshotCapturedAt() : null;

  const shellI18n = resolveRegionalDocumentLocale().then(async (runtime) => ({
    messages: await loadCoreMessages(runtime.locale, [
      "shared",
      "shell",
      "projectCostEstimate",
      "assistant",
    ]),
    runtime,
  }));
  // Workspace chrome reads are independent.
  const [
    workspaces,
    instanceAdminSession,
    setupContext,
    setupAcknowledgedAt,
    markets,
    enabledExperimentalModules,
    i18n,
    announcements,
  ] = await Promise.all([
    listWorkspaces(),
    getInstanceAdminSession(),
    loadSetupContext(projectRef),
    loadSetupAcknowledgedAt(session.user.id, projectRef),
    listProjectMarketOptions(projectRef),
    getExperimentalModules(projectRef),
    shellI18n,
    listEnabledInstanceAnnouncements(),
  ]);
  const { messages, runtime } = i18n;
  const active = workspaces.find((workspace) => workspace.id === projectRef);
  if (!active) {
    notFound();
  }
  const canCreateWorkspace = !isDemo && Boolean(session.user.id);
  // Same count the create action enforces, so the switcher blocks only what the server refuses.
  const [reachedProjectLimit, accountNotice, planStatus, workerLiveness] = await Promise.all([
    canCreateWorkspace ? optionalShellRead(readActorReachedProjectLimit(), "project_limit") : null,
    isDemo
      ? null
      : optionalShellRead(
          renderAccountNoticeExtension({ locale: runtime.locale, projectRef }),
          "account_notice",
        ),
    isDemo || !isCloud
      ? null
      : optionalShellRead(
          renderPlanStatusExtension({ userId: session.user.id, projectRef }),
          "plan_status",
        ),
    instanceAdminSession ? getWorkerLivenessDetails() : null,
  ]);
  const temporalIdentityComparison = workerLiveness
    ? compareWorkerTemporalIdentity(temporalDeploymentConfig(), workerLiveness)
    : null;
  // Only builds with an in-app support channel explain how to raise the limit.
  const projectLimit =
    reachedProjectLimit === null
      ? null
      : { canContactSupport: appExtensions.supportAvailable(), limit: reachedProjectLimit };
  // Demo identities are shared and their account settings are locked server-side.
  const canSetDefault = !isDemo;
  const cookieStore = await cookies();
  const theme = normalizeThemePreference(cookieStore.get("theme")?.value);
  const collapsed = isSidebarCollapsed(cookieStore.get("sidebar-collapsed")?.value);
  const setupProgress = resolveSetupProgress(setupContext);
  const setupCompleted = setupProgress.completed;
  const showGettingStarted =
    !isDemo && (!setupCompleted || !isSetupAcknowledgedAt(setupAcknowledgedAt));

  // Header meta + user role line follow the active workspace.
  const t = createIntlTranslator(runtime.locale, messages, runtime);
  const roleLine = workspaceRoleLine(active.role, active.name, active.domain, {
    inProject: (values) => t("shell.userMenu.roleInProject", values),
    roles: {
      admin: t("shell.userMenu.roles.admin"),
      auditor: t("shell.userMenu.roles.auditor"),
      member: t("shell.userMenu.roles.member"),
      owner: t("shell.userMenu.roles.owner"),
      viewer: t("shell.userMenu.roles.viewer"),
    },
  });
  const user = {
    avatarUrl: gravatarUrl(session.user.email, 34),
    email: session.user.email,
    name: session.user.name,
    roleLine,
    theme,
  };

  const activationHref = planStatus?.kind === "free" ? planStatus.href : null;

  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <ActivationLinkProvider href={activationHref} label={t("shell.activation.action")}>
        <AssistantProvider key={active.publicId} project={active.publicId}>
          <AppThemeRoot
            defaultTheme={serverThemeMode(theme)}
            data-shell-root
            data-collapsed={collapsed ? "true" : "false"}
            className={`min-h-dvh bg-bg text-fg ${workspaceShellGrid}`}
          >
            <ProjectWriteModeProvider
              canEditProject={
                active.writeMode === "active" && canProjectAction(active.role, "update", "project")
              }
              projectRef={projectRef}
              reasons={{
                migrated: t("shell.writeMode.reasons.migrated"),
                migration_hold: t("shell.writeMode.reasons.migrationHold"),
              }}
              writeMode={active.writeMode}
            >
              <SessionSpendProvider key={active.publicId}>
                <CommandPaletteProvider
                  markets={markets}
                  enabledExperimentalModules={enabledExperimentalModules}
                  projectId={active.publicId}
                  projectRef={projectRef}
                >
                  <AppRealtimeProvider key={active.publicId} projectRef={active.publicId}>
                    <Sidebar
                      activeProjectId={active.publicId}
                      canCreateWorkspace={canCreateWorkspace}
                      projectLimit={projectLimit}
                      canSetDefault={canSetDefault}
                      enabledExperimentalModules={enabledExperimentalModules}
                      planStatus={planStatus}
                      projectRef={projectRef}
                      setupCompleted={setupCompleted}
                      setupDoneCount={setupProgress.doneCount}
                      setupSettledCount={setupProgress.settledCount}
                      setupTotalCount={setupProgress.totalCount}
                      showGettingStarted={showGettingStarted}
                      showHostedLinks={isCloud}
                      user={user}
                      version={appVersion()}
                      workspaces={workspaces}
                    />
                    <AssistantContentReserve>
                      {announcements.map((announcement) => (
                        <InstanceAnnouncementBanner
                          key={announcement.id}
                          announcement={announcement}
                          defaultLinkLabel={t("shell.announcements.learnMore")}
                        />
                      ))}
                      {isDemo ? (
                        <DemoBanner
                          actor={demoActor?.kind ?? notFound()}
                          capturedAt={demoCapturedAt}
                          mode={demo.kind}
                        />
                      ) : null}
                      {accountNotice?.content}
                      <AppHeader
                        accountActions={
                          <Suspense fallback={null}>
                            <AchievementHeader />
                          </Suspense>
                        }
                        actions={
                          active.role === "owner" ? (
                            <Suspense fallback={<HeaderProviderSpendSkeleton />}>
                              <HeaderProviderSpendData projectRef={projectRef} />
                            </Suspense>
                          ) : null
                        }
                        utilityActions={<AssistantTrigger />}
                        activeProjectId={active.publicId}
                        canCreateWorkspace={canCreateWorkspace}
                        projectLimit={projectLimit}
                        canSetDefault={canSetDefault}
                        context={<Suspense fallback={<HeaderContextLoading />}>{context}</Suspense>}
                        enabledExperimentalModules={enabledExperimentalModules}
                        planStatus={planStatus}
                        projectRef={projectRef}
                        setupCompleted={setupCompleted}
                        setupDoneCount={setupProgress.doneCount}
                        setupSettledCount={setupProgress.settledCount}
                        setupTotalCount={setupProgress.totalCount}
                        showGettingStarted={showGettingStarted}
                        showHostedLinks={isCloud}
                        user={user}
                        workspaces={workspaces}
                      />
                      <ProjectWriteModeBanner />
                      <main className="min-w-0 flex-1 px-4 py-4 sm:px-5 lg:px-7 lg:py-5.5">
                        {children}
                      </main>
                      <AppFooter
                        schemaStatus={
                          instanceAdminSession && workerLiveness
                            ? workerLiveness.schemaComparison === "ok"
                              ? "ok"
                              : workerLiveness.schemaComparison === "unknown"
                                ? "unknown"
                                : "drift"
                            : undefined
                        }
                        showInstanceAdmin={Boolean(instanceAdminSession)}
                        temporalIdentityDetail={temporalIdentityComparison?.detail}
                        temporalIdentityStatus={temporalIdentityComparison?.status}
                        workerStatus={
                          instanceAdminSession && workerLiveness ? workerLiveness.status : undefined
                        }
                      />
                    </AssistantContentReserve>
                  </AppRealtimeProvider>
                </CommandPaletteProvider>
              </SessionSpendProvider>
            </ProjectWriteModeProvider>
          </AppThemeRoot>
        </AssistantProvider>
      </ActivationLinkProvider>
    </FeatureMessagesProvider>
  );
}
