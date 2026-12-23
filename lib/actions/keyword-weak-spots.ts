"use server";
import { withAchievementUse } from "@/lib/achievements/record-use";
import { acceptedActionPaymentSchema } from "@/lib/action-payment/schema";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { captureProjectWork } from "@/lib/challenge-report/capture-project-work";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { WEAK_SPOT_MAX_KEYWORDS } from "@/lib/keyword-research/weak-spots";
import { findKeywordWeakSpots } from "@/lib/keyword-research/weak-spots-service";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { ProviderCallError } from "@/lib/providers/call-error";
import { canonicalKeySchema } from "@/lib/schemas/keyword";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";
import { withLookupBudgetResult } from "./lookup-budget-result";

const findKeywordWeakSpotsActionSchema = z.object({
  acceptedPayment: acceptedActionPaymentSchema.optional(),
  connectionId: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((value) => isPublicIdOfType(value, "conn"))
    .optional(),
  estimateOnly: z.boolean().default(false),
  fresh: z.boolean().default(false),
  keywords: z.array(z.string().trim().min(1).max(200)).min(1).max(WEAK_SPOT_MAX_KEYWORDS),
  locationKey: canonicalKeySchema.optional(),
  maxCostCents: z.number().nonnegative().optional(),
  paymentOptionId: z.string().min(1).max(120).optional(),
  projectId: z.string().trim().min(1).max(120),
});

export type FindKeywordWeakSpotsActionInput = z.input<typeof findKeywordWeakSpotsActionSchema>;
export type FindKeywordWeakSpotsAction = typeof findKeywordWeakSpotsAction;
export type FindKeywordWeakSpotsActionResult = Awaited<ReturnType<FindKeywordWeakSpotsAction>>;

export async function findKeywordWeakSpotsAction(input: FindKeywordWeakSpotsActionInput) {
  const data = parseActionInput(findKeywordWeakSpotsActionSchema, input);
  const actor = await getActionActor();
  const project = await requireProjectScope(actor, "create", data.projectId, { type: "keyword" });

  try {
    const outcome = await withAchievementUse(
      actor.id,
      "findKeywordWeakSpots",
      data.estimateOnly,
      () =>
        withLookupBudgetResult(() =>
          findKeywordWeakSpots({
            ...data,
            actorId: actor.id,
            origin: APP_REQUEST_ORIGIN,
            projectId: project.id,
            requirePayment: !data.estimateOnly,
          }),
        ),
    );
    if (outcome.ok && "checkedCount" in outcome && outcome.checkedCount > 0) {
      recordAppAction(actor);
      captureProjectWork(actor.id, project.id);
    }
    return outcome;
  } catch (error) {
    if (error instanceof ProviderCallError && error.code === "provider_account_restricted") {
      return {
        ...(error.costCents == null ? {} : { costCents: error.costCents }),
        ok: false as const,
        reason: "account_restricted" as const,
      };
    }
    throw error;
  }
}
