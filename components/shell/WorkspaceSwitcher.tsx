"use client";

import { useDefaultProject } from "@/components/shell/use-default-project";
import {
  WorkspaceCreateRow,
  type WorkspaceProjectLimit,
} from "@/components/shell/WorkspaceCreateRow";
import { MENU_ROW_STYLE, WorkspaceRow } from "@/components/shell/WorkspaceRow";
import {
  WorkspaceSwitcherTrigger,
  type WorkspaceTriggerVariant,
} from "@/components/shell/WorkspaceSwitcherTrigger";
import {
  type WorkspaceLabelFormatter,
  workspaceSublabel,
} from "@/components/shell/workspace-labels";
import {
  estimateWorkspaceMenuHeight,
  resolveWorkspaceMenuPlacement,
  WORKSPACE_MENU_RAIL_GAP,
  WORKSPACE_MENU_WIDTH,
  type WorkspaceMenuPlacement,
  workspaceMenuOrigins,
} from "@/components/shell/workspace-menu-placement";
import { Divider } from "@/components/ui/Divider";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import type { WorkspaceSummary } from "@/lib/queries/workspaces";
import { UI_RADIUS_ROLES } from "@/lib/ui/design-role-tokens";
import { CheckIcon as Check } from "@phosphor-icons/react/dist/csr/Check";
import { StackIcon as Stack } from "@phosphor-icons/react/dist/csr/Stack";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";

export type { WorkspaceProjectLimit };

const MENU_ID = "workspace-switcher-menu";

const PAPER_STYLE = {
  backgroundColor: "var(--bg-elev)",
  border: "1px solid var(--border-control)",
  borderRadius: UI_RADIUS_ROLES.card,
  boxShadow: "none",
  color: "var(--fg)",
  maxWidth: "calc(100vw - 16px)",
  padding: "6px",
  width: WORKSPACE_MENU_WIDTH,
} as const;

const DIVIDER_STYLE = {
  borderColor: "var(--border)",
  marginLeft: "-6px",
  marginRight: "-6px",
  marginTop: "4px",
  marginBottom: "4px",
} as const;

type WorkspaceSearchHeaderProps = {
  inputRef: (node: HTMLInputElement | null) => void;
  onSearchChange: (value: string) => void;
  search: string;
  labels: {
    find: string;
    findPlaceholder: string;
  };
};

function WorkspaceSearchHeader({
  inputRef,
  onSearchChange,
  search,
  labels,
}: Readonly<WorkspaceSearchHeaderProps>) {
  return (
    <div className="-mx-1.5 -mt-1.5 mb-1.5 flex h-10 items-center gap-2 border-border border-b px-3">
      <input
        data-menu-search
        aria-label={labels.find}
        className="min-w-0 flex-1 bg-transparent text-[12px] text-fg outline-none placeholder:text-fg-muted [&::-webkit-search-cancel-button]:hidden"
        onChange={(event) => onSearchChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") event.stopPropagation();
        }}
        placeholder={labels.findPlaceholder}
        ref={inputRef}
        type="search"
        value={search}
      />
      <kbd className="flex-none rounded-control border border-border-control px-1.5 py-0.5 text-[9px] text-fg-muted">
        Esc
      </kbd>
    </div>
  );
}

export type WorkspaceSwitcherProps = {
  activeProjectId: string;
  /** Compact header triggers omit the keyword-count sublabel. */
  collapsed?: boolean;
  compact?: boolean;
  canCreateWorkspace: boolean;
  /** Shows the default-project star on rows the entry page could open. */
  canSetDefault?: boolean;
  className?: string;
  /** Set when the account owns as many projects as it may: creation shows as blocked. */
  projectLimit?: WorkspaceProjectLimit | null;
  /** `ghost` (default) is transparent until hover; `boxed` sits on its own elevated card. */
  variant?: WorkspaceTriggerVariant;
  workspaces: WorkspaceSummary[];
};

export function WorkspaceSwitcher({
  activeProjectId,
  canCreateWorkspace,
  canSetDefault = false,
  className,
  collapsed = false,
  compact = false,
  projectLimit = null,
  variant = "ghost",
  workspaces,
}: Readonly<WorkspaceSwitcherProps>) {
  const t = useTranslations("shell.workspace");
  const labels: WorkspaceLabelFormatter = {
    keywordCount: (count) => t("keywordCount", { count }),
    newProject: () => t("newProject"),
    noData: (count) => t("noData", { count }),
  };
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [placement, setPlacement] = useState<WorkspaceMenuPlacement>("up");
  const [search, setSearch] = useState("");
  // Last rendered menu height. A plain ref written from a callback ref, so the flip needs no
  // effect: the open handler reads a real measurement from the previous render.
  const menuHeightRef = useRef(0);
  const { defaultProjectId, toggleDefault } = useDefaultProject(workspaces);
  const open = Boolean(anchorEl);
  const focusSearch = useCallback(
    (node: HTMLInputElement | null) => {
      if (node && open) node.focus();
    },
    [open],
  );

  const activeIndex = Math.max(
    0,
    workspaces.findIndex((w) => w.id === activeProjectId),
  );
  const active = workspaces[activeIndex];
  const actionCount = canCreateWorkspace ? 2 : 1;

  function openMenu(event: React.MouseEvent<HTMLButtonElement>) {
    const trigger = event.currentTarget;
    const menuHeight =
      menuHeightRef.current || estimateWorkspaceMenuHeight(workspaces.length, actionCount);
    setPlacement(resolveWorkspaceMenuPlacement(trigger.getBoundingClientRect().top, menuHeight));
    setAnchorEl(trigger);
  }

  function close() {
    setSearch("");
    setAnchorEl(null);
  }

  function onTriggerClick(event: React.MouseEvent<HTMLButtonElement>) {
    // Same-tick backdropClick already scheduled close(); stale `anchorEl` still
    // looks open, so treating this as a toggle closes instead of opening again.
    if (anchorEl) {
      close();
      return;
    }
    openMenu(event);
  }

  function measureMenu(node: HTMLElement | null) {
    if (node) {
      menuHeightRef.current = node.offsetHeight;
    }
  }

  const { anchorOrigin, offset } = workspaceMenuOrigins(false, placement);
  const pathname = usePathname();
  const isAllProjects =
    pathname === "/app/projects" || pathname?.endsWith("/app/projects") === true;
  const sublabel = compact || !active ? null : workspaceSublabel(active, labels);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleWorkspaces = normalizedSearch
    ? workspaces.filter(
        (workspace) =>
          workspace.name.toLocaleLowerCase().includes(normalizedSearch) ||
          workspace.domain.toLocaleLowerCase().includes(normalizedSearch),
      )
    : workspaces;

  return (
    // The switcher follows the brand, so a 12px gap keeps the two controls grouped without
    // competing with the navigation below.
    <div className={`relative ${compact ? "" : "w-full"} flex-none ${className ?? "mt-3"}`}>
      <WorkspaceSwitcherTrigger
        allProjects={isAllProjects}
        collapsed={collapsed}
        compact={compact}
        domain={active?.domain ?? ""}
        menuId={MENU_ID}
        name={isAllProjects ? t("allProjects") : (active?.name ?? t("project"))}
        onOpen={onTriggerClick}
        open={open}
        sublabel={isAllProjects ? null : sublabel}
        variant={variant}
      />
      <Menu
        anchorEl={anchorEl}
        align="start"
        side={collapsed ? "right" : anchorOrigin.vertical}
        // The centred 36px trigger ends 22px before the rail edge.
        sideOffset={collapsed ? 22 + WORKSPACE_MENU_RAIL_GAP : undefined}
        // Don't restore focus to the trigger on close: a mouse-opened menu otherwise
        // leaves a lingering focus-visible ring on the switcher after it closes.
        autoFocus={false}
        instant
        restoreFocus={false}
        id={MENU_ID}
        onClose={close}
        open={open}
        listProps={{ "aria-label": t("projects"), style: { padding: 0 } }}
        contentProps={{
          ref: measureMenu,
          style: collapsed ? PAPER_STYLE : { ...PAPER_STYLE, ...offset },
        }}
      >
        <WorkspaceSearchHeader
          inputRef={focusSearch}
          labels={{ find: t("find"), findPlaceholder: t("findPlaceholder") }}
          onSearchChange={setSearch}
          search={search}
        />
        <div className="-mx-1.5 mb-1.5 border-b border-border px-1.5 pb-1.5">
          <MenuItem
            aria-current={isAllProjects ? "true" : undefined}
            component={Link}
            href="/app/projects"
            onClick={close}
            style={{ ...MENU_ROW_STYLE, marginBottom: 0 }}
          >
            <span className="grid h-[30px] w-[30px] flex-none place-items-center rounded-control text-fg-muted">
              <Stack aria-hidden size={14} weight="regular" />
            </span>
            <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight text-fg">
              {t("allProjects")}
            </span>
            {isAllProjects ? (
              <Check aria-hidden className="flex-none text-fg" size={14} weight="regular" />
            ) : null}
          </MenuItem>
        </div>
        {visibleWorkspaces.map((workspace) => (
          <WorkspaceRow
            active={!isAllProjects && workspace.id === activeProjectId}
            defaultStar={
              canSetDefault && workspace.onboardingCompletedAt !== null
                ? {
                    isDefault: workspace.id === defaultProjectId,
                    onToggle: () => void toggleDefault(workspace.id),
                  }
                : undefined
            }
            key={workspace.id}
            onSelect={close}
            workspace={workspace}
          />
        ))}
        {visibleWorkspaces.length === 0 ? (
          <p className="m-0 px-[9px] py-3 text-[12px] leading-relaxed text-fg-muted">
            {t("empty")}
          </p>
        ) : null}
        {/* No settings row: the rail already has Settings, and it points at the same screen.
            The switcher is for changing workspace, not a second way into the same page. */}
        {canCreateWorkspace ? <Divider style={DIVIDER_STYLE} /> : null}
        {canCreateWorkspace ? (
          <WorkspaceCreateRow
            description={t("createDescription")}
            label={t("create")}
            onSelect={close}
            projectLimit={projectLimit}
          />
        ) : null}
      </Menu>
    </div>
  );
}
