import { acceptedActionPaymentSchema } from "@/lib/action-payment/schema";
import { isPublicIdOfType } from "@/lib/db/public-id";
import type { LaunchRankCheckRunResult } from "@/lib/rank-check/runs/launch-types";
import { runSelectionSpecSchema } from "@/lib/rank-check/runs/selection";
import { serpDepthValues } from "@/lib/serp/constants";
import { z } from "zod";

export const launchRankCheckRunActionSchema = z
  .object({
    paymentOptionId: z.string().min(1).max(120).optional(),
    acceptedPayment: acceptedActionPaymentSchema.optional(),
    depth: z.union(serpDepthValues.map((depth) => z.literal(depth))).optional(),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
    previewToken: z.string().min(1),
    projectId: z.string().refine((value) => isPublicIdOfType(value, "prj"), "Project not found."),
    providerId: z.string().trim().min(1).max(120).optional(),
    spec: runSelectionSpecSchema,
  })
  .strict();

export type LaunchRankCheckRunActionInput = z.infer<typeof launchRankCheckRunActionSchema>;
export type LaunchRankCheckRunActionFailure = {
  code:
    | "usage_reconciliation_required"
    | "budget_missing"
    | "budget_exhausted"
    | "cost_limit_exceeded"
    | "measurement_policy_unconfigured"
    | "measurement_policy_unsupported"
    | "measurement_policy_capability_unsupported"
    | "no_provider"
    | "payment_already_executed"
    | "payment_unavailable"
    | "preview_expired"
    | "preview_mismatch"
    | "sample_project";
  message: string;
  status: "not_started";
};
export type LaunchRankCheckRunActionResult =
  | LaunchRankCheckRunActionFailure
  | LaunchRankCheckRunResult;
