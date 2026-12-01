export const WORKSPACE_RAIL_QUERY = "(min-width: 640px)";
export const WORKSPACE_PHONE_QUERY = "(width < 640px)";
export const WORKSPACE_TABLET_QUERY = "(640px <= width < 1024px)";

// Reserve the rail before hydration and give fixed controls the same offset.
export const workspaceShellGrid =
  "[--app-sidebar-width:0px] sm:grid sm:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)] sm:[--app-sidebar-width:80px] data-[collapsed=false]:lg:[--app-sidebar-width:270px]";

export const workspaceRailFrame =
  "sticky top-0 z-50 hidden h-dvh min-h-dvh flex-col overflow-hidden border-r border-border bg-bg-sidebar";
