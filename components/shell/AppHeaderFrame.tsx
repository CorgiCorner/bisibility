import { AppHeaderTitle } from "@/components/shell/AppHeaderTitle";
import { AppHeaderToolbar } from "@/components/shell/AppHeaderToolbar";
import { CommandPaletteTrigger } from "@/components/shell/CommandPalette";
import { MobileNav } from "@/components/shell/MobileNav";
import { OperationsTray } from "@/components/shell/OperationsTray";
import type { PlanStatus } from "@/components/shell/plan-status";
import { RealtimeIndicator } from "@/components/shell/RealtimeIndicator";
import type { ShellUser } from "@/components/shell/SidebarFooter";
import { SidebarUserButton } from "@/components/shell/SidebarUserButton";
import type { WorkspaceProjectLimit } from "@/components/shell/WorkspaceSwitcher";
import type { WorkspaceSummary } from "@/lib/queries/workspaces";
import type { ExperimentalModuleKey } from "@/lib/settings/experimental-modules";
import type { ReactNode } from "react";

export type AppHeaderFrameProps = {
  actions?: ReactNode;
  accountActions?: ReactNode;
  utilityActions?: ReactNode;
  activeProjectId: string;
  canCreateWorkspace: boolean;
  /** Set when the account owns as many projects as it may: creation shows as blocked. */
  projectLimit?: WorkspaceProjectLimit | null;
  canSetDefault?: boolean;
  /**
   * The context slot, already rendered by the route that knows there is one. It is the market
   * axis today; an engine axis is coming, which is why neither this prop nor the slot names one.
   * Absent means no slot, which is what the account routes mount.
   */
  context?: ReactNode;
  enabledExperimentalModules?: readonly ExperimentalModuleKey[];
  notificationControl: ReactNode;
  operationsTrayDefaultOpen?: boolean;
  planStatus?: PlanStatus | null;
  projectRef: string;
  setupCompleted?: boolean;
  setupDoneCount?: number;
  setupSettledCount?: number;
  setupTotalCount?: number;
  showGettingStarted?: boolean;
  showHostedLinks?: boolean;
  showOperationsTray?: boolean;
  showRealtime?: boolean;
  user?: ShellUser;
  version?: string;
  workspaces: WorkspaceSummary[];
};

export function AppHeaderFrame({
  actions,
  accountActions,
  utilityActions,
  activeProjectId,
  canCreateWorkspace,
  projectLimit = null,
  canSetDefault,
  context,
  enabledExperimentalModules = [],
  notificationControl,
  operationsTrayDefaultOpen = false,
  planStatus = null,
  projectRef,
  setupCompleted = false,
  setupDoneCount = 0,
  setupSettledCount = 0,
  setupTotalCount = 4,
  showGettingStarted = false,
  showHostedLinks = false,
  showOperationsTray = true,
  showRealtime = true,
  user,
  version,
  workspaces,
}: Readonly<AppHeaderFrameProps>) {
  return (
    <header className="relative z-40 grid grid-cols-[auto_minmax(5rem,1fr)_minmax(0,auto)_auto] items-center gap-2 border-b border-border bg-bg-sidebar px-4 py-3 sm:flex sm:flex-nowrap sm:gap-3 sm:px-5 lg:px-7 lg:py-3.5">
      <MobileNav
        activeProjectId={activeProjectId}
        canCreateWorkspace={canCreateWorkspace}
        projectLimit={projectLimit}
        canSetDefault={canSetDefault}
        enabledExperimentalModules={enabledExperimentalModules}
        planStatus={planStatus}
        projectRef={projectRef}
        setupCompleted={setupCompleted}
        setupDoneCount={setupDoneCount}
        setupSettledCount={setupSettledCount}
        setupTotalCount={setupTotalCount}
        showGettingStarted={showGettingStarted}
        showHostedLinks={showHostedLinks}
        user={user}
        version={version}
        workspaces={workspaces}
      />
      <div
        className="col-start-2 row-start-1 min-w-0 sm:max-w-[42%] sm:flex-none"
        data-testid="header-title-cell"
      >
        <AppHeaderTitle setupCompleted={setupCompleted} setupTotalCount={setupTotalCount} />
      </div>
      <AppHeaderToolbar context={context}>
        <div className="ml-auto flex flex-none items-center gap-3">
          <div className="flex flex-none items-center gap-1.5 empty:hidden sm:gap-2.5">
            {showRealtime ? (
              <span className="hidden empty:hidden xl:inline-flex">
                <RealtimeIndicator />
              </span>
            ) : null}
            {actions}
            {showOperationsTray ? (
              <OperationsTray defaultOpen={operationsTrayDefaultOpen} projectRef={projectRef} />
            ) : null}
          </div>
          <div className="flex flex-none items-center gap-1.5 sm:gap-2.5">
            <div className="lg:hidden">
              <CommandPaletteTrigger variant="header" />
            </div>
            {utilityActions}
            {notificationControl}
            <span className="hidden empty:hidden xl:inline-flex">{accountActions}</span>
          </div>
        </div>
      </AppHeaderToolbar>
      {user ? (
        <div className="col-start-4 row-start-1 flex-none" data-header-account="">
          <SidebarUserButton collapsed showHostedLinks={showHostedLinks} user={user} />
        </div>
      ) : null}
    </header>
  );
}
