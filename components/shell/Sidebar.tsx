"use client";

import { CommandPaletteTrigger } from "@/components/shell/CommandPalette";
import { GettingStartedNavLink } from "@/components/shell/GettingStartedNavLink";
import type { PlanStatus } from "@/components/shell/plan-status";
import { useSidebarCollapsed } from "@/components/shell/SidebarCollapsedState";
import type { ShellUser } from "@/components/shell/SidebarFooter";
import { SidebarFooter } from "@/components/shell/SidebarFooter";
import { SidebarRailGroups } from "@/components/shell/SidebarRail";
import { SidebarToggleIcon } from "@/components/shell/SidebarToggleIcon";
import {
  type WorkspaceProjectLimit,
  WorkspaceSwitcher,
} from "@/components/shell/WorkspaceSwitcher";
import {
  WORKSPACE_PHONE_QUERY,
  WORKSPACE_TABLET_QUERY,
  workspaceRailFrame,
} from "@/components/shell/workspace-shell-layout";
import { Tooltip } from "@/components/ui/Tooltip";
import { useScrollEdges } from "@/components/ui/use-scroll-edges";
import { navContextFromPathname, navItems } from "@/lib/nav/nav-items";
import type { WorkspaceSummary } from "@/lib/queries/workspaces";
import { appPath } from "@/lib/routing/app-path";
import type { ExperimentalModuleKey } from "@/lib/settings/experimental-modules";
import { cn } from "@/lib/ui/cn";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

export type SidebarProps = {
  version?: string;
  activeHref?: string;
  activeProjectId: string;
  canCreateWorkspace: boolean;
  /** Set when the account owns as many projects as it may: creation shows as blocked. */
  projectLimit?: WorkspaceProjectLimit | null;
  canSetDefault?: boolean;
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
  workspaces: WorkspaceSummary[];
};

export function Sidebar({
  activeHref,
  activeProjectId,
  canCreateWorkspace,
  projectLimit = null,
  canSetDefault,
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
}: Readonly<SidebarProps>) {
  const t = useTranslations("shell.navigation");
  const { collapsed: desktopCollapsed, setCollapsed } = useSidebarCollapsed();
  const { edges, setScroller } = useScrollEdges("vertical");
  // On the first paint the compact controls fit both rail widths.
  const tablet = useMediaQuery(WORKSPACE_TABLET_QUERY, true);
  const phone = useMediaQuery(WORKSPACE_PHONE_QUERY);
  const collapsed = tablet || desktopCollapsed;
  const pathname = usePathname();
  // Unmount any open rail popups when the rail gives way to the mobile drawer.
  if (phone) return null;

  const currentHref = activeHref ?? pathname ?? appPath(projectRef, "dashboard");
  const allItems = navItems(
    projectRef,
    navContextFromPathname(currentHref),
    enabledExperimentalModules,
  );

  function handleToggle() {
    setCollapsed(!desktopCollapsed);
  }

  return (
    <aside
      data-collapsed={collapsed ? "true" : "false"}
      className={[
        workspaceRailFrame,
        "sm:flex",
        // Collapsed drops the horizontal padding entirely: the 22px row margin, not the rail
        // padding, is what positions the tile column.
        collapsed ? "px-0 py-3.5" : "p-3.5",
      ].join(" ")}
    >
      <div className="flex-none">
        {desktopCollapsed && !tablet ? (
          <Tooltip placement="right" content={t("expandSidebar")}>
            <button
              aria-label={t("expandSidebar")}
              className="ml-5.5 grid size-9 cursor-e-resize place-items-center rounded-control p-0 text-fg transition-colors hover:bg-bg-sunken focus-visible:-outline-offset-2"
              onClick={handleToggle}
              type="button"
            >
              <SidebarToggleIcon aria-hidden data-testid="sidebar-expand-icon" />
            </button>
          </Tooltip>
        ) : (
          <div className={tablet ? undefined : "flex h-9 w-full items-center gap-2 px-[11px]"}>
            <WorkspaceSwitcher
              key={tablet ? "tablet" : "desktop"}
              activeProjectId={activeProjectId}
              canCreateWorkspace={canCreateWorkspace}
              projectLimit={projectLimit}
              canSetDefault={canSetDefault}
              className={tablet ? "mt-0" : "mt-0 min-w-0 flex-1"}
              collapsed={tablet}
              compact
              workspaces={workspaces}
            />
            {tablet ? null : (
              <div className="ml-auto flex flex-none items-center gap-2">
                <CommandPaletteTrigger variant="sidebar" />
                <button
                  aria-label={t("collapseSidebar")}
                  className="grid h-[30px] w-[30px] flex-none cursor-w-resize place-items-center rounded-control p-0 text-fg-muted transition-colors hover:bg-bg-sunken hover:text-fg focus-visible:-outline-offset-2"
                  onClick={handleToggle}
                  type="button"
                >
                  <SidebarToggleIcon aria-hidden data-testid="sidebar-collapse-icon" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {/* The nav region is the only part of the column allowed to give: on a short viewport it
          scrolls and everything around it keeps its size, so the brand, the switcher and the
          version line stay where the user reaches for them. */}
      <div className="relative mt-4 flex min-h-0 flex-1 flex-col">
        <nav
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]",
            // The scrollbar sits on the column edge; the padding moves inside the scroll area.
            !collapsed && "-mr-3.5 pr-3.5",
          )}
          ref={collapsed ? setScroller : null}
        >
          <div className="flex flex-col gap-0.5">
            {showGettingStarted ? (
              <GettingStartedNavLink
                collapsed={collapsed}
                currentHref={currentHref}
                doneCount={setupDoneCount}
                projectRef={projectRef}
                setupComplete={setupCompleted}
                settledCount={setupSettledCount}
                totalCount={setupTotalCount}
              />
            ) : null}
            <SidebarRailGroups collapsed={collapsed} currentHref={currentHref} items={allItems} />
          </div>
        </nav>
        {collapsed && edges.start ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-4 bg-linear-to-b from-bg-sidebar to-transparent"
            data-sidebar-fade="top"
          />
        ) : null}
        {collapsed && edges.end ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-linear-to-t from-bg-sidebar to-transparent"
            data-sidebar-fade="bottom"
          />
        ) : null}
      </div>
      <SidebarFooter
        collapsed={collapsed}
        planStatus={planStatus}
        projectRef={projectRef}
        showBrand
        showHostedLinks={showHostedLinks}
        user={user}
        version={version}
      />
    </aside>
  );
}
