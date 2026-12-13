import { z } from "zod";

export const AI_SEARCH_METRIC_CHANGE = "ai_search_metric_change";
export const AI_SEARCH_METRICS = ["clicks", "impressions", "ctr"] as const;
export const AI_SEARCH_DIRECTIONS = ["drop", "rise"] as const;
export const AI_SEARCH_WINDOW_DAYS = [7, 28] as const;
export const AI_SEARCH_MIN_VOLUME_MAX = 1_000_000;
export const AI_SEARCH_THRESHOLD_MAX = { drop: 100, rise: 1000 } as const;

export const AI_SEARCH_RULE_DEFAULTS = {
  changePct: 25,
  direction: "drop",
  metric: "clicks",
  minVolume: 200,
  windowDays: 7,
} as const;

function formNumber(value: unknown) {
  if (typeof value !== "string") return value;
  return value.trim() ? Number(value) : null;
}

const directionSchema = z.enum(AI_SEARCH_DIRECTIONS, { error: "Choose a direction." });
const metricSchema = z.enum(AI_SEARCH_METRICS, { error: "Choose a metric." });
const minVolumeError = `Enter a whole number from 0 to ${AI_SEARCH_MIN_VOLUME_MAX}.`;
const minVolumeSchema = z
  .number({ error: minVolumeError })
  .int(minVolumeError)
  .min(0, minVolumeError)
  .max(AI_SEARCH_MIN_VOLUME_MAX, minVolumeError);
const windowSchema = z.literal(AI_SEARCH_WINDOW_DAYS, { error: "Choose a 7- or 28-day window." });
const thresholdError = (max: number) => `Enter a whole percentage from 1 to ${max}.`;

export const aiSearchRuleFields = {
  direction: directionSchema.nullable().optional(),
  metric: metricSchema.nullable().optional(),
  minVolume: z.preprocess(formNumber, minVolumeSchema.nullable().optional()),
  windowDays: windowSchema.nullable().optional(),
};

const thresholdMessage = thresholdError(AI_SEARCH_THRESHOLD_MAX.rise);
const aiSearchRuleParamsObject = z.object({
  changePct: z
    .number({ error: thresholdMessage })
    .int(thresholdMessage)
    .min(1, thresholdMessage)
    .max(AI_SEARCH_THRESHOLD_MAX.rise, thresholdMessage),
  direction: directionSchema,
  metric: metricSchema,
  minVolume: minVolumeSchema,
  windowDays: windowSchema,
});

function refineDirectionThreshold(
  { changePct, direction }: { changePct?: number; direction?: AiSearchDirection },
  ctx: z.RefinementCtx,
) {
  if (
    direction !== undefined &&
    changePct !== undefined &&
    changePct > AI_SEARCH_THRESHOLD_MAX[direction]
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["changePct"],
      message: thresholdError(AI_SEARCH_THRESHOLD_MAX[direction]),
    });
  }
}

export const aiSearchRuleParamsSchema =
  aiSearchRuleParamsObject.superRefine(refineDirectionThreshold);

// At the action boundary only submitted fields are known. The service validates
// the full rule after merging these fields with the saved configuration.
export const aiSearchRulePatchSchema = aiSearchRuleParamsObject
  .partial()
  .superRefine(refineDirectionThreshold);

export function mergeAiSearchRuleInputs(
  submitted: Partial<Record<keyof AiSearchRuleParams, unknown>>,
  base: Record<keyof AiSearchRuleParams, unknown> = AI_SEARCH_RULE_DEFAULTS,
) {
  return {
    changePct: submitted.changePct === undefined ? base.changePct : submitted.changePct,
    direction: submitted.direction === undefined ? base.direction : submitted.direction,
    metric: submitted.metric === undefined ? base.metric : submitted.metric,
    minVolume: submitted.minVolume === undefined ? base.minVolume : submitted.minVolume,
    windowDays: submitted.windowDays === undefined ? base.windowDays : submitted.windowDays,
  };
}

export type AiSearchRuleParams = z.infer<typeof aiSearchRuleParamsSchema>;
export type AiSearchMetric = AiSearchRuleParams["metric"];
export type AiSearchDirection = AiSearchRuleParams["direction"];

export function aiSearchVolumeMetric(metric: AiSearchMetric) {
  return metric === "clicks" ? "clicks" : "impressions";
}
