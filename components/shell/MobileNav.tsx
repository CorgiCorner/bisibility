"use client";

import type { PlanStatus } from "@/components/shell/plan-status";
import type { ShellUser } from "@/components/shell/SidebarFooter";
import { SidebarFooter } from "@/components/shell/SidebarFooter";
import { SidebarNav } from "@/components/shell/SidebarNav";
import {
  type WorkspaceProjectLimit,
  WorkspaceSwitcher,
} from "@/components/shell/WorkspaceSwitcher";
import { WORKSPACE_RAIL_QUERY } from "@/components/shell/workspace-shell-layout";
import { DialogSurface as Drawer } from "@/components/ui/DialogSurface";
import type { WorkspaceSummary } from "@/lib/queries/workspaces";
import type { ExperimentalModuleKey } from "@/lib/settings/experimental-modules";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { ListIcon as List } from "@phosphor-icons/react/dist/csr/List";
import { useTranslations } from "next-intl";
import { useState } from "react";

export type MobileNavProps = {
  activeHref?: string;
  activeProjectId: string;
  canCreateWorkspace: boolean;
  /** Set when the account owns as many projects as it may: creation shows as blocked. */
  projectLimit?: WorkspaceProjectLimit | null;
  canSetDefault?: boolean;
  defaultOpen?: boolean;
  enabledExperimentalModules?: readonly ExperimentalModuleKey[];
  planStatus?: PlanStatus | null;
  projectRef: string;
  setupCompleted?: boolean;
  setupDoneCount?: number;
  setupSettledCount?: number;
  setupTotalCount?: number;
  showGettingStarted?: boolean;
  showHostedLinks?: boolean;
  user?: ShellUser;
  version?: string;
  workspaces: WorkspaceSummary[];
};

export function MobileNav({
  activeHref,
  activeProjectId,
  canCreateWorkspace,
  projectLimit = null,
  canSetDefault,
  defaultOpen = false,
  enabledExperimentalModules = [],
  planStatus = null,
  projectRef,
  setupCompleted = false,
  setupDoneCount = 0,
  setupSettledCount = 0,
  setupTotalCount = 4,
  showGettingStarted = false,
  showHostedLinks = false,
  user,
  version,
  workspaces,
}: Readonly<MobileNavProps>) {
  const t = useTranslations("shell.navigation");
  const [open, setOpen] = useState(defaultOpen);
  const hasRail = useMediaQuery(WORKSPACE_RAIL_QUERY);
  if (hasRail) {
    // Tear down the portal and clear its open state before returning to a phone width.
    if (open) setOpen(false);
    return null;
  }
  const close = () => setOpen(false);

  return (
    <>
      <span className="flex-none sm:hidden">
        <button
          aria-label={t("menu")}
          className="grid h-9 w-9 flex-none place-items-center rounded-control border-0 bg-transparent p-0 text-fg-muted shadow-none transition-colors hover:bg-bg-sunken hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-solid"
          onClick={() => setOpen(true)}
          type="button"
        >
          <List aria-hidden size={17} weight="regular" />
        </button>
      </span>
      <Drawer
        side="left"
        open={open}
        onClose={close}
        contentProps={{
          style: {
            backgroundColor: "var(--bg-sidebar)",
            borderRight: "1px solid var(--border)",
            boxShadow: "none",
            color: "var(--fg)",
            width: 248,
          },
        }}
      >
        <div className="flex min-h-dvh flex-col px-3.5 py-4">
          <div className="flex h-12 flex-none items-center px-[11px] pt-1">
            <WorkspaceSwitcher
              activeProjectId={activeProjectId}
              canCreateWorkspace={canCreateWorkspace}
              projectLimit={projectLimit}
              canSetDefault={canSetDefault}
              className="mt-0 w-full"
              compact
              workspaces={workspaces}
            />
          </div>
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <SidebarNav
              activeHref={activeHref}
              enabledExperimentalModules={enabledExperimentalModules}
              onNavigate={close}
              projectRef={projectRef}
              setupCompleted={setupCompleted}
              setupDoneCount={setupDoneCount}
              setupSettledCount={setupSettledCount}
              setupTotalCount={setupTotalCount}
              showGettingStarted={showGettingStarted}
            />
          </div>
          <SidebarFooter
            onNavigate={close}
            planStatus={planStatus}
            projectRef={projectRef}
            showBrand
            showHostedLinks={showHostedLinks}
            user={user}
            version={version}
          />
        </div>
      </Drawer>
    </>
  );
}
