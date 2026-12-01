"use server";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/api/responses";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { syncProjectTrafficNow } from "@/lib/traffic/sync-now";
import { z } from "zod";
import {
  getActionActor,
  parseActionInput,
  requireProjectScope,
  revalidateKeywordViews,
} from "./_shared";

const syncProjectTrafficSchema = z.object({
  projectId: z.string().trim().min(1).max(120),
});

export type SyncProjectTrafficInput = z.infer<typeof syncProjectTrafficSchema>;

export async function syncProjectTraffic(input: unknown) {
  const data = parseActionInput(syncProjectTrafficSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "update", data.projectId, { type: "project" });
  const summary = await syncProjectTrafficNow({ actorId: actor.id, projectId: project.id }).catch(
    (error: unknown) => {
      if (!isActivationRequiredError(error)) throw error;
      return {
        projectId: project.id,
        connections: 0,
        keywordSnapshots: 0,
        pageSnapshots: 0,
        runs: [],
        skipped: [],
        refusal: { reason: error.reason, message: ACTIVATION_REQUIRED_DETAIL },
      };
    },
  );
  if (
    summary.runs.some(
      (run) => run.status === "succeeded_with_data" || run.status === "succeeded_empty",
    )
  )
    recordAppAction(actor);
  revalidateKeywordViews();

  return summary;
}
