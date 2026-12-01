import "server-only";
import { normalizeSchedule } from "@/lib/actions/_schedule";
import type { Actor } from "@/lib/auth/authorize";
import { prisma } from "@/lib/db/prisma";
import { keywordIdsWhere } from "@/lib/keywords/ids-where";
import { lockProjectForProviderMutation } from "@/lib/provider-allocations/project-lock";
import { setKeywordCadence } from "@/lib/rank-check/schedules/keyword-cadence";
import { scheduleNotFound } from "./errors";
import { commitReviewedScheduleWrite, type ScheduleWriteOptions } from "./review-commit";

export function setKeywordScheduleManual(
  projectId: string,
  actor: Actor,
  keywordIds: readonly string[],
  options: ScheduleWriteOptions,
) {
  return commitReviewedScheduleWrite({
    actor,
    change: { op: "keywords", keywordIds, scheduleId: null },
    options,
    projectId,
    run: () =>
      prisma.$transaction(async (tx) => {
        await lockProjectForProviderMutation(tx, projectId);
        const keywords = await tx.keyword.findMany({
          where: { ...keywordIdsWhere(projectId, [...keywordIds]), archivedAt: null },
          select: { id: true },
        });
        if (keywords.length !== keywordIds.length) throw scheduleNotFound();
        const processed = await setKeywordCadence(
          tx,
          projectId,
          keywords.map(({ id }) => id),
          normalizeSchedule({
            frequency: "manual",
            cronExpression: null,
            jitterMinutes: 60,
            timezone: "UTC",
          }),
          actor.id,
          "frequency",
        );
        return { updated: processed.size };
      }),
  });
}
