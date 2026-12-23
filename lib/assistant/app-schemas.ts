import { z } from "zod";
import { ASSISTANT_EFFORTS } from "./effort";
import { MAX_USER_TEXT_CHARS } from "./wire";

export const APP_SCREEN_TYPES = ["keyword", "site_audit", "alert", "domain"] as const;

/** The app names what the person is looking at. It never sends the content of the screen. */
export const appScreenSchema = z
  .object({ id: z.string().min(1).max(64), type: z.enum(APP_SCREEN_TYPES) })
  .strict();
export type AppScreen = z.infer<typeof appScreenSchema>;

export const appTurnSchema = z
  .object({
    context: appScreenSchema.nullish(),
    conversation_id: z.string().min(1).max(64).nullable(),
    effort: z.enum(ASSISTANT_EFFORTS).nullish(),
    max_output_tokens: z.number().int().positive().max(10_000_000).nullish(),
    model_id: z.string().min(1).max(100).nullish(),
    request_id: z.uuid(),
    retry_of_run_id: z.string().min(1).max(64).nullish(),
    text: z.string().trim().min(1).max(MAX_USER_TEXT_CHARS).nullish(),
  })
  .strict()
  .refine((value) => Boolean(value.text) !== Boolean(value.retry_of_run_id), {
    message: "Provide exactly one of text or retry_of_run_id.",
  });

export const appDecisionSchema = z
  .object({
    args_hash: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(["approve", "deny"]),
    max_cost_cents: z.number().int().nonnegative().nullable(),
    request_id: z.uuid(),
  })
  .strict();
