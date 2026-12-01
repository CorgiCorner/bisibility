import type { PreviewRankCheckRunActionInput } from "@/lib/actions/rank-check-run-preview-result";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import type { RankCheckRunProject } from "./launch-types";
import type { RankCheckRunPreviewInput } from "./preview-types";

/**
 * The preview input for every signed-in app entry point. The payment quote a preview signs binds
 * the actor and the chosen payment option, and the launch checks both, so a preview built without
 * them can never be started.
 */
export function appRunPreviewInput(
  actor: { id: string },
  project: RankCheckRunProject,
  data: PreviewRankCheckRunActionInput,
): RankCheckRunPreviewInput {
  return {
    actorId: actor.id,
    paymentOptionId: data.paymentOptionId,
    depth: data.depth,
    origin: APP_REQUEST_ORIGIN,
    project,
    providerId: data.providerId,
    spec: data.spec,
    trigger: data.trigger ?? "api",
  };
}
