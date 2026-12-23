import "server-only";

import { loadDataSources } from "@/lib/data-sources/load";
import { type DataSourceStatus, REFRESHABLE_SOURCES } from "@/lib/data-sources/model";
import { refreshDataSources } from "@/lib/data-sources/refresh";
import { z } from "zod";
import type { ApiContext } from "./context";
import { requireApiPublicId } from "./public-id";
import { resourceResponse } from "./responses";
import { objectBody, parseApiInput, readJsonBody, scopedProject } from "./surface";

export const refreshProjectSchema = z
  .object({ sources: z.array(z.enum(REFRESHABLE_SOURCES)).min(1).max(10).optional() })
  .strict();

export function dataSourceResource(source: DataSourceStatus) {
  return {
    id: source.id,
    last_success_at: source.lastSuccessAt?.toISOString() ?? null,
    next_at: source.nextAt?.toISOString() ?? null,
    reason: source.reason,
    refresh: source.refresh,
    refreshing: source.refreshing,
    state: source.state,
  };
}

export async function getProjectDataSources(ctx: ApiContext, projectId: string) {
  const denied = scopedProject(ctx, projectId);
  if (denied) return denied;
  const { project } = ctx.auth;
  const sources = await loadDataSources([project.id], new Date());
  return resourceResponse(
    {
      project_id: requireApiPublicId(project.publicId ?? "", "prj"),
      sources: (sources.get(project.id) ?? []).map(dataSourceResource),
    },
    { headers: ctx.headers },
  );
}

export async function refreshProjectData(ctx: ApiContext, projectId: string) {
  const denied = scopedProject(ctx, projectId);
  if (denied) return denied;
  const body = parseApiInput(refreshProjectSchema, objectBody(await readJsonBody(ctx)));
  const { project } = ctx.auth;
  const outcomes = await refreshDataSources({
    actorId: ctx.actorId ?? null,
    now: new Date(),
    projectId: project.id,
    sources: body.sources ?? REFRESHABLE_SOURCES,
  });
  return resourceResponse(
    {
      project_id: requireApiPublicId(project.publicId ?? "", "prj"),
      sources: outcomes.map(({ id, nextAllowedAt, reason, status }) => ({
        id,
        next_allowed_at: nextAllowedAt,
        reason,
        status,
      })),
    },
    { headers: ctx.headers },
  );
}
