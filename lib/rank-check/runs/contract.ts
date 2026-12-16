import { actionPaymentReceiptSchema } from "@/lib/action-payment/schema";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { providerIdSchema } from "@/lib/schemas/provider";
import { SEARCH_SYNC_STATUS_VOCABULARY } from "@/lib/search-insights/sync/control-model";
import { z } from "zod";
import type { RunScheduleTiming } from "./start-facts";

export const RUN_TRIGGERS = ["manual", "scheduled", "api", "retry"] as const;
export const runTriggerSchema = z.enum(RUN_TRIGGERS);
export type RunTrigger = z.infer<typeof runTriggerSchema>;

export const SELECTION_KINDS = [
  "single",
  "selected",
  "filter",
  "all",
  "scheduled_due",
  "retry_failed",
  "rerun",
  "legacy_schedule",
] as const;
export const selectionKindSchema = z.enum(SELECTION_KINDS);
export type SelectionKind = z.infer<typeof selectionKindSchema>;

export const RUN_STATUSES = [
  "planned",
  "blocked",
  "queued",
  "running",
  "cancelling",
  "completed",
  "cancelled",
] as const;
export const runStatusSchema = z.enum(RUN_STATUSES);
export type RunStatus = z.infer<typeof runStatusSchema>;

export const ACTIVE_RUN_STATUSES = ["queued", "running", "cancelling"] as const;

export const RUN_OUTCOMES = ["succeeded", "partial", "failed", "deferred"] as const;
export const runOutcomeSchema = z.enum(RUN_OUTCOMES);
export type RunOutcome = z.infer<typeof runOutcomeSchema>;

export const ITEM_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
  "deferred",
  "cancelled",
  "skipped",
  "blocked",
] as const;
export const itemStatusSchema = z.enum(ITEM_STATUSES);
export type ItemStatus = z.infer<typeof itemStatusSchema>;

export const SEND_UNCONFIRMED_REASON = "send_unconfirmed";

export const PARENT_RELATIONS = ["retry_failed", "retry_deferred", "rerun"] as const;
export const parentRelationSchema = z.enum(PARENT_RELATIONS);
export type ParentRelation = z.infer<typeof parentRelationSchema>;

export const TERMINAL_RUN_STATUSES = ["completed", "cancelled"] as const;
export const TERMINAL_ITEM_STATUSES = [
  "completed",
  "failed",
  "deferred",
  "cancelled",
  "skipped",
  "blocked",
] as const;

const nonNegativeIntegerSchema = z.number().int().nonnegative();

export const runCountsSchema = z.object({
  requested: nonNegativeIntegerSchema,
  total: nonNegativeIntegerSchema,
  skipped: nonNegativeIntegerSchema,
  blocked: nonNegativeIntegerSchema.optional(),
  completed: nonNegativeIntegerSchema,
  failed: nonNegativeIntegerSchema,
  deferred: nonNegativeIntegerSchema,
  cancelled: nonNegativeIntegerSchema,
});
export type RunCounts = z.infer<typeof runCountsSchema>;

const nullableIsoDatetimeSchema = z.iso.datetime().nullable();
const runScheduleTimingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("spread_across_day") }),
  z.object({ kind: z.literal("spread_across_interval") }),
  z.object({ kind: z.literal("starts_at_scheduled_time") }),
  z.object({ kind: z.literal("starts_within_minutes"), minutes: nonNegativeIntegerSchema }),
]) satisfies z.ZodType<RunScheduleTiming>;
const nullableRankCheckRunIdSchema = z
  .string()
  .refine((value) => Boolean(isPublicIdOfType(value, "rcr")))
  .nullable();

export const rankCheckProviderSchema = providerIdSchema.extract([
  "dataforseo",
  "serpapi",
  "local-sequence",
]);
export type RankCheckProvider = z.infer<typeof rankCheckProviderSchema>;

export const rankCheckOperationSchema = z.object({
  recent: z
    .object({
      up: nonNegativeIntegerSchema,
      down: nonNegativeIntegerSchema,
      underReview: nonNegativeIntegerSchema,
      incidentHref: z.string().nullable(),
    })
    .optional(),
  payment: actionPaymentReceiptSchema.optional(),
  budget: z
    .object({
      capCents: z.number().int().nonnegative(),
      // Confirmed ledger spend keeps fractional cents; it is never truncated.
      spentCents: z.number().nonnegative(),
    })
    .nullable()
    .optional(),
  kind: z.literal("rank_check"),
  id: z.string().startsWith("rcr_"),
  status: runStatusSchema,
  outcome: runOutcomeSchema.nullable(),
  trigger: runTriggerSchema,
  selectionKind: selectionKindSchema,
  counts: runCountsSchema,
  keywordCount: nonNegativeIntegerSchema,
  targetCount: nonNegativeIntegerSchema,
  startedTargets: nonNegativeIntegerSchema.optional(),
  hasRunningTargets: z.boolean().optional(),
  firstNotBefore: nullableIsoDatetimeSchema.optional(),
  scheduleTiming: runScheduleTimingSchema.nullable().optional(),
  provider: rankCheckProviderSchema.nullable().optional(),
  providerLabel: z.string().min(1).nullable().optional(),
  nativeEstimate: z
    .object({
      providerId: z.string().nullable(),
      unit: z.enum(["cents", "units"]).nullable(),
      quantity: z.number().nonnegative().nullable(),
      unknownTargets: nonNegativeIntegerSchema,
    })
    .optional(),
  estimatedCostCents: z.number().int(),
  // Ledger actuals keep fractional cents and stay null while a receipt is
  // unconfirmed; never zero-fill a missing measurement.
  costCents: z.number().nonnegative().nullable(),
  usage: z
    .object({
      actual: nonNegativeIntegerSchema.nullable(),
      estimated: nonNegativeIntegerSchema.nullable(),
      unit: z.literal("operations"),
    })
    .nullable()
    .optional(),
  blockedReason: z.string().nullable(),
  expiryBlockedReason: z.string().nullable().optional(),
  etaSeconds: nonNegativeIntegerSchema.nullable().optional(),
  plannedFor: nullableIsoDatetimeSchema,
  nextCheckAt: nullableIsoDatetimeSchema,
  snapshotAt: z.iso.datetime().optional(),
  startedAt: nullableIsoDatetimeSchema,
  finishedAt: nullableIsoDatetimeSchema,
  parentRunId: nullableRankCheckRunIdSchema,
});
export type RankCheckOperation = z.infer<typeof rankCheckOperationSchema>;

export const gscImportOperationSchema = z.object({
  capabilities: z.object({
    pause: z.boolean(),
    resume: z.boolean(),
    retry: z.boolean(),
  }),
  kind: z.literal("gsc_import"),
  id: z.string(),
  presentation: z.object({
    action: z.enum(["pause", "reconnect", "resume", "retry"]).nullable(),
    supportingText: z.string().nullable(),
    title: z.enum(SEARCH_SYNC_STATUS_VOCABULARY),
  }),
  property: z.string().min(1),
  state: z.string(),
  progress: z.object({
    done: nonNegativeIntegerSchema.nullable(),
    total: nonNegativeIntegerSchema.nullable(),
  }),
});
export type GscImportOperation = z.infer<typeof gscImportOperationSchema>;

export const operationSnapshotSchema = z.discriminatedUnion("kind", [
  rankCheckOperationSchema,
  gscImportOperationSchema,
]);
export type OperationSnapshot = z.infer<typeof operationSnapshotSchema>;
