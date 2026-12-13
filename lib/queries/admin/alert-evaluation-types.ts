import type { AlertEvaluationOutcome } from "@/lib/generated/prisma/enums";

export const ALERT_EVALUATION_OUTCOMES = [
  "fired",
  "no_match",
  "skipped_invalid_params",
  "skipped_incomplete_data",
  "skipped_cooldown_only",
  "duplicate_prevented",
  "failed",
] as const satisfies readonly AlertEvaluationOutcome[];

export const ALERT_PROPERTY_STALE_DAYS = 3;
