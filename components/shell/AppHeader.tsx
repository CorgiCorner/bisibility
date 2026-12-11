import { AppHeaderFrame } from "@/components/shell/AppHeaderFrame";
import { NotificationBell } from "@/components/shell/NotificationBell";
import type { PlanStatus } from "@/components/shell/plan-status";
import type { ShellUser } from "@/components/shell/SidebarFooter";
import type { WorkspaceProjectLimit } from "@/components/shell/WorkspaceSwitcher";
import { appVersion } from "@/lib/app-version";
import type { WorkspaceSummary } from "@/lib/queries/workspaces";
import type { ExperimentalModuleKey } from "@/lib/settings/experimental-modules";
import type { ReactNode } from "react";

export type AppHeaderProps = {
  actions?: ReactNode;
  accountActions?: ReactNode;
  utilityActions?: ReactNode;
  activeProjectId: string;
  allProjects?: boolean;
  canCreateWorkspace: boolean;
  /** Set when the account owns as many projects as it may: creation shows as blocked. */
  projectLimit?: WorkspaceProjectLimit | null;
  canSetDefault?: boolean;
  context?: ReactNode;
  enabledExperimentalModules?: readonly ExperimentalModuleKey[];
  planStatus?: PlanStatus | null;
  projectRef: string;
  setupCompleted?: boolean;
  setupDoneCount?: number;
  setupSettledCount?: number;
  setupTotalCount?: number;
  showGettingStarted?: boolean;
  showHostedLinks?: boolean;
  showOperationsTray?: boolean;
  user?: ShellUser;
  workspaces: WorkspaceSummary[];
};

export function AppHeader({
  actions,
  accountActions,
  utilityActions,
  activeProjectId,
  allProjects = false,
  canCreateWorkspace,
  projectLimit = null,
  canSetDefault,
  context,
  enabledExperimentalModules = [],
  planStatus = null,
  projectRef,
  setupCompleted = false,
  setupDoneCount = 0,
  setupSettledCount = 0,
  setupTotalCount = 4,
  showGettingStarted = false,
  showHostedLinks = false,
  showOperationsTray = true,
  user,
  workspaces,
}: Readonly<AppHeaderProps>) {
  return (
    <AppHeaderFrame
      actions={actions}
      accountActions={accountActions}
      utilityActions={utilityActions}
      activeProjectId={activeProjectId}
      canCreateWorkspace={canCreateWorkspace}
      projectLimit={projectLimit}
      canSetDefault={canSetDefault}
      context={context}
      enabledExperimentalModules={enabledExperimentalModules}
      notificationControl={
        <NotificationBell
          allProjects={allProjects}
          projectId={activeProjectId}
          projectRef={projectRef}
        />
      }
      planStatus={planStatus}
      projectRef={projectRef}
      setupCompleted={setupCompleted}
      setupDoneCount={setupDoneCount}
      setupSettledCount={setupSettledCount}
      setupTotalCount={setupTotalCount}
      showGettingStarted={showGettingStarted}
      showHostedLinks={showHostedLinks}
      showOperationsTray={showOperationsTray}
      showRealtime={!allProjects}
      user={user}
      version={appVersion()}
      workspaces={workspaces}
    />
  );
}
