import "server-only";

import type { ProjectRef } from "@/lib/routing/app-path";
import { cache } from "react";
import { hydrateProjectsOverview, type ProjectOverviewItem } from "./projects-overview-hydrate";
import { listWorkspaces } from "./workspaces";

export type {
  ProjectOverviewItem,
  ProjectOverviewTrackedSummary,
} from "./projects-overview-hydrate";

const perRequestCache: typeof cache = typeof cache === "function" ? cache : (fn) => fn;

export const listProjectsOverview = perRequestCache(async (): Promise<ProjectOverviewItem[]> => {
  const workspaces = await listWorkspaces();
  return hydrateProjectsOverview(workspaces, new Date());
});

export const getProjectOverviewSnapshot = perRequestCache(
  async (projectRef: ProjectRef): Promise<ProjectOverviewItem | null> => {
    const workspaces = await listWorkspaces();
    const target = workspaces.find((ws) => ws.publicId === projectRef);
    if (!target) return null;
    const items = await hydrateProjectsOverview([target], new Date());
    return items[0] ?? null;
  },
);
