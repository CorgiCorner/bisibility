import { actionPaymentReceiptSchema } from "@/lib/action-payment/schema";
import { canonicalJson } from "@/lib/ai-tracking/identity";
import { SuggestionGenerationError } from "@/lib/ai-tracking/suggestions/generation-schema";
import { Prisma } from "@/lib/generated/prisma/client";
import { meterOperationReference, receiptOperationId } from "@/lib/metering/operation-reference";
import { canonicalReceipt, readCanonicalUsage } from "@/lib/metering/usage-read";
import { closedUnknownUsage } from "@/lib/provider-usage/uncertainty-closeout-state";
import { z } from "zod";
import type { GenerationReceipt } from "./generation-contract";
import { reconcileProjectGenerations } from "./generation-reconciliation";
import { requireFound, type TrackingTransaction } from "./shared";

const draftSchema = z
  .object({
    draftId: z.uuid(),
    text: z.string().min(1).max(64000),
    category: z.enum(["neutral", "branded", "comparative"]),
    provenance: z.literal("model_generated_hypothesis"),
    evidenceIds: z.array(z.string()).length(0),
    popularity: z.null(),
    accepted: z.literal(false),
  })
  .strict();
export const resultSchema = z
  .object({
    payment: actionPaymentReceiptSchema.optional(),
    originalPayment: actionPaymentReceiptSchema.optional(),
    generationId: z.string(),
    drafts: z.array(draftSchema).min(1).max(30),
    costUsd: z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .nullable(),
    costState: z.enum(["confirmed", "unknown"]),
    method: z.literal("model_generated_hypothesis"),
    limitations: z.array(z.string().max(2000)).max(20),
  })
  .strict()
  .refine(
    (result) => Buffer.byteLength(canonicalJson(result), "utf8") <= 64 * 1024,
    "Generated drafts exceed retained result bound.",
  );
export async function requireResolvedGenerations(
  tx: TrackingTransaction,
  projectId: string,
  exceptId?: string,
) {
  await reconcileProjectGenerations(tx, projectId, exceptId);
  const open = await tx.aiTrackingSuggestionGeneration.findMany({
    where: {
      projectId,
      ...(exceptId ? { id: { not: exceptId } } : {}),
      OR: [{ state: { in: ["claimed", "submission_started", "submission_unknown"] } }],
    },
    select: { publicId: true, attemptId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  // An operator can close a request whose cost stays unknown; it must not hold later work.
  const closed = open.length
    ? new Set(
        (
          await readCanonicalUsage(
            Prisma.sql`"projectId"=${projectId} AND feature='ai_tracking'
              AND "correlationId" IN (${Prisma.join(open.map((row) => row.attemptId))}) AND ${closedUnknownUsage}`,
            tx,
          )
        ).map((row) => row.correlationId),
      )
    : new Set<string | null>();
  const unresolved = open.find((row) => !closed.has(row.attemptId));
  const unknown = unresolved
    ? []
    : await readCanonicalUsage(
        Prisma.sql`"projectId"=${projectId} AND feature='ai_tracking' AND "measurementStatus"<>'recorded'
          AND NOT ${closedUnknownUsage}`,
        tx,
      );
  if (unresolved || unknown.length)
    throw new SuggestionGenerationError(
      409,
      "usage_reconciliation_required",
      unresolved
        ? "Project has an unresolved suggestion generation; reconcile its native receipt before another paid attempt."
        : "Project has unresolved AI usage; reconcile its native receipt before another paid attempt.",
      unresolved?.publicId,
    );
}
export async function validateReceipt(
  tx: TrackingTransaction,
  projectId: string,
  connectionId: string,
  receipt: GenerationReceipt,
) {
  if (
    receipt.connectionId !== connectionId ||
    !receipt.credentialVersion ||
    (receipt.amountUsd !== null && !/^\d+(\.\d+)?$/.test(receipt.amountUsd))
  )
    throw new Error("Generation receipt identity invalid.");
  const operationId = receiptOperationId(receipt);
  if (operationId) {
    const ledger = requireFound(
      await canonicalReceipt(tx, projectId, operationId, connectionId),
      "Generation native ledger receipt",
    );
    if (ledger.providerCredentialVersion !== receipt.credentialVersion)
      throw new Error("Generation credential version conflicts with canonical evidence.");
    if (
      ["confirmed", "derived"].includes(receipt.state) &&
      (ledger.measurementStatus !== "recorded" ||
        receipt.amountUsd === null ||
        !ledger.costCents?.div(100).equals(new Prisma.Decimal(receipt.amountUsd)))
    )
      throw new Error("Generation cost conflicts with authoritative native ledger.");
    return meterOperationReference(ledger.id, ledger.namespace);
  }
  return null;
}
