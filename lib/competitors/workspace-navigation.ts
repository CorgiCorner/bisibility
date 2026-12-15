import { appPath } from "@/lib/routing/app-path";
import type { CompetitorScope } from "./scope-model";

export const COMPETITOR_WORKSPACE_TABS = ["overview", "gap", "discover", "tracked"] as const;
export type CompetitorWorkspaceTab = (typeof COMPETITOR_WORKSPACE_TABS)[number];

export function parseCompetitorTab(raw?: string | null): CompetitorWorkspaceTab | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "overview" ||
    normalized === "gap" ||
    normalized === "discover" ||
    normalized === "tracked"
  ) {
    return normalized;
  }
  return null;
}

export function defaultCompetitorTab(managedCount: number): CompetitorWorkspaceTab {
  return managedCount === 0 ? "discover" : "overview";
}

export function competitorWorkspaceHref(
  projectRef: string,
  options: {
    outcome?: string | null;
    q?: string | null;
    rival?: string | null;
    scope?: CompetitorScope | null;
    tab?: CompetitorWorkspaceTab | null;
    viewId?: string | null;
  } = {},
) {
  const params = new URLSearchParams();
  if (options.tab) params.set("tab", options.tab);
  if (options.viewId !== undefined) {
    if (options.viewId === "") params.set("view", "");
    else if (options.viewId) params.set("view", options.viewId);
  }
  if (options.scope) {
    params.set("device", options.scope.device);
    params.set("engine", options.scope.engine);
    params.set("location", options.scope.locationId);
  }
  if (options.rival) params.set("rival", options.rival);
  if (options.outcome) params.set("outcome", options.outcome);
  if (options.q) params.set("q", options.q);
  const query = params.toString();
  const base = appPath(projectRef, "competitors");
  return query ? `${base}?${query}` : base;
}
