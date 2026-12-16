import { z } from "zod";

const epochSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)$/u)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n);
const durationSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();

export const configureMeasurementPolicyWireSchema = z
  .object({
    expectedPolicyEpoch: epochSchema,
    manualTtlMs: durationSchema,
    cadenceGraceMs: durationSchema,
    confirmed: z.literal(true),
  })
  .strict();
