import { trackingCamelizeKeys } from "@/lib/api/ai-tracking-keys";
import { parseTrackingRunApiPlan } from "@/lib/api/ai-tracking-run-input";
import { ApiInputError } from "@/lib/api/errors";
import { providerOrigin } from "@/lib/api/request-origin";
import { scheduleKinds, scheduleStates } from "@/lib/api/schedules-input";
import { ScheduleMutationError } from "@/lib/schedules/errors";
import { scheduleMessage } from "@/lib/schedules/messages";
import { keywordScheduleBaseSchema } from "@/lib/schemas/keyword";
import { z } from "zod";
import type { ScheduleToolContext } from "./schedule-tool-auth";

export const reviewInput = z
  .object({
    preview_token: z.string().min(1).max(8192).optional(),
    expected_revision: z.string().min(1).max(256).optional(),
    window_start: z.iso.datetime().optional(),
    consent_summary: z.unknown().optional(),
  })
  .strict()
  .optional();

const cadence = z
  .object({
    frequency: keywordScheduleBaseSchema.shape.frequency.optional(),
    cron_expression: z.string().min(1).max(200).nullable().optional(),
    timezone: z.string().min(1).max(100).nullable().optional(),
    time_of_day: z.string().nullable().optional(),
    jitter_minutes: z.number().int().min(0).max(120).optional(),
  })
  .strict();

export const writeFields = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    cadence: cadence.optional(),
    settings: z
      .object({
        provider_policy: z.string().nullable().optional(),
        serp_depth: z.number().int().nullable().optional(),
        configuration: z.record(z.string(), z.unknown()).optional(),
        consent: z.boolean().optional(),
      })
      .strict()
      .optional(),
    state: z.enum(scheduleStates).optional(),
    expected_version: z.number().int().nonnegative().optional(),
  })
  .strict();

export const createInput = writeFields.extend({
  kind: z.enum(scheduleKinds),
  name: z.string().trim().min(1).max(200),
  cadence,
});
export const updateInput = writeFields.extend({ schedule_id: z.string() });
export const membershipInput = z
  .object({
    keyword_ids: z
      .array(z.string().regex(/^kw_[a-z][a-z0-9]{23}$/))
      .min(1)
      .max(500),
    schedule_id: z
      .string()
      .regex(/^sch_[a-z][a-z0-9]{23}$/)
      .nullable(),
  })
  .strict();

export type ScheduleWriteFields = z.infer<typeof writeFields>;

export function invalidScheduleInput() {
  return new ApiInputError(scheduleMessage("mcpInvalidChange"));
}

export function aiScheduleFields(
  context: ScheduleToolContext,
  fields: ScheduleWriteFields,
  currentlyActive = false,
) {
  const { cadence, settings, name, state } = fields;
  const native = context.origin.surface === "app";
  if (
    (cadence?.frequency && cadence.frequency !== "custom_cron") ||
    cadence?.time_of_day !== undefined ||
    cadence?.jitter_minutes !== undefined ||
    settings?.provider_policy !== undefined ||
    settings?.serp_depth !== undefined
  )
    throw invalidScheduleInput();
  const configuration = settings?.configuration
    ? parseTrackingRunApiPlan({
        ...z.record(z.string(), z.unknown()).parse(trackingCamelizeKeys(settings.configuration)),
        ...(native ? { requirePayment: true } : {}),
        paymentConsent: undefined,
        actorId: context.actor.id,
        actorCredential: providerOrigin(context.origin).credential,
        entrySource: context.origin.source,
        origin: "manual",
        // A stable template value keeps the preview and save claims identical.
        idempotencyKey: "schedule-template",
      })
    : undefined;
  // The web stamps the recurring payment review on every app save; the assistant gets the same
  // policy and a web handoff instead of a generic failure when it holds no reviewed quote.
  const active = state === undefined ? currentlyActive : state === "active";
  if (
    native &&
    configuration &&
    (configuration.paymentScope !== "recurring" || (active && !configuration.acceptedPayment))
  )
    throw new ScheduleMutationError(
      "schedule_command_required",
      scheduleMessage("mcpAiPaymentReview"),
    );
  return {
    ...(name === undefined ? {} : { name }),
    ...(cadence?.cron_expression === undefined ? {} : { cron: cadence.cron_expression }),
    ...(cadence?.timezone === undefined ? {} : { timezone: cadence.timezone }),
    ...(state === undefined ? {} : { enabled: state === "active" }),
    ...(configuration ? { configuration } : {}),
  };
}

export function rankScheduleFields(fields: ScheduleWriteFields) {
  if (fields.settings?.configuration || fields.settings?.consent !== undefined)
    throw invalidScheduleInput();
  return {
    name: fields.name,
    cronExpression: fields.cadence?.cron_expression,
    frequency: fields.cadence?.frequency,
    timezone: fields.cadence?.timezone,
    timeOfDay: fields.cadence?.time_of_day,
    jitterMinutes: fields.cadence?.jitter_minutes,
    providerPolicy: fields.settings?.provider_policy,
    serpDepth: fields.settings?.serp_depth,
  };
}
