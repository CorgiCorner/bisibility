import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

export type AlertEvaluationResult = Pick<
  Prisma.AlertEvaluationRunUncheckedCreateInput,
  "outcome" | "periodEnd" | "matchingItemCount" | "storedItemCount" | "evidenceBytes"
> & {
  errorCode?: "invalid_params" | "evaluation_failed" | "evidence_too_large";
};

export async function recordAlertEvaluation(
  data: Omit<Prisma.AlertEvaluationRunUncheckedCreateInput, "finishedAt" | "errorCode"> &
    AlertEvaluationResult,
) {
  try {
    await prisma.alertEvaluationRun.create({ data: { ...data, finishedAt: new Date() } });
  } catch {
    // This write is outside the evaluation transaction and must not affect its result.
    console.warn("[alerts] Could not record evaluation run", { conditionType: data.conditionType });
  }
}

export const ALERT_EVALUATION_RETENTION_DAYS = 30;

export function pruneAlertEvaluationRuns(now: Date) {
  const cutoff = new Date(now.getTime() - ALERT_EVALUATION_RETENTION_DAYS * 86_400_000);
  return prisma.alertEvaluationRun.deleteMany({ where: { finishedAt: { lt: cutoff } } });
}
