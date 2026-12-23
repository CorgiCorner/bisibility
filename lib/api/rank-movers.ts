import "server-only";

import { RANK_MOVER_PERIODS } from "@/lib/queries/rank-mover-periods";
import { loadRankMovers, type RankMove } from "@/lib/queries/rank-movers";
import { z } from "zod";
import type { ApiContext } from "./context";
import { locationKeyParam } from "./keyword-list";
import { requireApiPublicId } from "./public-id";
import { resourceResponse } from "./responses";
import { parseApiInput, scopedProject } from "./surface";

export const rankMoversQuerySchema = z.object({
  device: z.enum(["desktop", "mobile"]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  locationKey: z.string().min(1).max(200).optional(),
  period: z.enum(RANK_MOVER_PERIODS).default("7"),
});

function moveResource(move: RankMove) {
  return {
    change:
      move.fromPosition === null || move.toPosition === null
        ? null
        : move.fromPosition - move.toPosition,
    country_code: move.countryCode,
    device: move.device,
    from_checked_at: move.fromCheckedAt.toISOString(),
    from_position: move.fromPosition,
    keyword: move.keyword,
    keyword_id: requireApiPublicId(move.keywordPublicId, "kw"),
    location: move.locationName,
    location_key: move.locationKey,
    movement: move.movement,
    to_checked_at: move.toCheckedAt.toISOString(),
    to_position: move.toPosition,
  };
}

export async function listRankMovers(ctx: ApiContext, projectId: string) {
  const denied = scopedProject(ctx, projectId);
  if (denied) return denied;
  const query = parseApiInput(rankMoversQuerySchema, Object.fromEntries(ctx.url.searchParams));
  const { project } = ctx.auth;
  const movers = await loadRankMovers({
    device: query.device,
    limit: query.limit,
    locationKey: locationKeyParam(query.locationKey) ?? undefined,
    now: new Date(),
    periodDays: Number(query.period),
    projectId: project.id,
  });
  return resourceResponse(
    {
      compared_count: movers.comparedCount,
      down_count: movers.downCount,
      drops: movers.drops.map(moveResource),
      gains: movers.gains.map(moveResource),
      period_days: Number(query.period),
      project_id: requireApiPublicId(project.publicId ?? "", "prj"),
      up_count: movers.upCount,
    },
    { headers: ctx.headers },
  );
}
