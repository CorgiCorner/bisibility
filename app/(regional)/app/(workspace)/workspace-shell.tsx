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
import { instanceFooterStatus } from "@/lib/ops/instance-footer-status";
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
  allProjects?: boolean;
  children: ReactNode;
  /** Header context slot rendered by the matched parallel route; omitted on `/app/projects` and account routes. */
  context?: ReactNode;
  projectRef: string;
  showOperationsTray?: boolean;
};

export async function WorkspaceShell({
  allProjects = false,
  children,
  context,
  projectRef,
  showOperationsTray = true,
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
  const footerStatus =
    instanceAdminSession && workerLiveness ? instanceFooterStatus(workerLiveness) : {};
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
  const showGettingStarted =
    !isDemo && (!setupProgress.completed || !isSetupAcknowledgedAt(setupAcknowledgedAt));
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
  const freePlan = planStatus?.kind === "free" ? planStatus : null;
  const paletteWorkspaces = workspaces.map(({ domain, name, publicId }) => ({
    domain,
    name,
    publicId,
  }));
  const chromeProps = {
    activeProjectId: active.publicId,
    canCreateWorkspace,
    canSetDefault,
    enabledExperimentalModules,
    planStatus,
    projectLimit,
    projectRef,
    setupCompleted: setupProgress.completed,
    setupDoneCount: setupProgress.doneCount,
    setupSettledCount: setupProgress.settledCount,
    setupTotalCount: setupProgress.totalCount,
    showGettingStarted,
    showHostedLinks: isCloud,
    user,
    workspaces,
  };
  return (
    <FeatureMessagesProvider
      locale={runtime.locale}
      messages={messages}
      timeZone={runtime.timeZone}
    >
      <ActivationLinkProvider
        freeCheckHref={freePlan?.freeCheckHref ?? null}
        href={freePlan?.href ?? null}
        label={t("shell.activation.action")}
      >
        <AssistantProvider key={active.publicId} disabled={allProjects} project={active.publicId}>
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
                  allProjects={allProjects}
                  markets={markets}
                  enabledExperimentalModules={enabledExperimentalModules}
                  projectId={active.publicId}
                  projectRef={projectRef}
                  workspaces={paletteWorkspaces}
                >
                  <AppRealtimeProvider key={active.publicId} projectRef={active.publicId}>
                    <Sidebar {...chromeProps} version={appVersion()} />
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
                        {...chromeProps}
                        accountActions={
                          <Suspense fallback={null}>
                            <AchievementHeader />
                          </Suspense>
                        }
                        actions={
                          !allProjects && active.role === "owner" ? (
                            <Suspense fallback={<HeaderProviderSpendSkeleton />}>
                              <HeaderProviderSpendData projectRef={projectRef} />
                            </Suspense>
                          ) : null
                        }
                        allProjects={allProjects}
                        context={<Suspense fallback={<HeaderContextLoading />}>{context}</Suspense>}
                        showOperationsTray={showOperationsTray}
                        utilityActions={allProjects ? null : <AssistantTrigger />}
                      />
                      {allProjects ? null : <ProjectWriteModeBanner />}
                      <main className="min-w-0 flex-1 px-4 py-4 sm:px-5 lg:px-7 lg:py-5.5">
                        {children}
                      </main>
                      <AppFooter
                        {...footerStatus}
                        showInstanceAdmin={Boolean(instanceAdminSession)}
                        temporalIdentityDetail={temporalIdentityComparison?.detail}
                        temporalIdentityStatus={temporalIdentityComparison?.status}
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
