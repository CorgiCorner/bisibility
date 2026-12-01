"use server";

import {
  getActionActor,
  parseActionInput,
  requireProjectScope,
  revalidateSettingsViews,
} from "@/lib/actions/_shared";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";

const alteredResultsSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
  restoreAlteredSerpResults: z.boolean(),
});

/** Project owners choose whether rank checks restore altered Google results. */
export async function setRestoreAlteredSerpResults(input: unknown) {
  const data = parseActionInput(alteredResultsSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "update", data.projectId, {
    requiredRole: "owner",
    type: "project",
  });
  const before = await prisma.project.findUniqueOrThrow({
    select: { restoreAlteredSerpResults: true },
    where: { id: project.id },
  });
  const updated = await prisma.project.update({
    data: { restoreAlteredSerpResults: data.restoreAlteredSerpResults },
    select: { restoreAlteredSerpResults: true },
    where: { id: project.id },
  });
  recordAppAction(actor);
  await writeAudit({
    action: "settings.altered_results.update",
    actorId: actor.id,
    after: { restoreAlteredSerpResults: updated.restoreAlteredSerpResults },
    before: { restoreAlteredSerpResults: before.restoreAlteredSerpResults },
    projectId: project.id,
    targetId: project.publicId,
    targetType: "project",
  });
  revalidateSettingsViews();
  return { restoreAlteredSerpResults: updated.restoreAlteredSerpResults };
}
