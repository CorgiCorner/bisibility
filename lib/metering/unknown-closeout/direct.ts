import type { Prisma } from "@/lib/generated/prisma/client";
import { Prisma as SQL } from "@/lib/metering/store/host-sql";

/**
 * Evidence that our side of a request without a queued task is over. The request itself carries no
 * provider task to look up, so its business owner and its age are the only proof available.
 */
export type DirectCloseoutProof = {
  /** Cost certainty of the latest receipt; null when no receipt was ever recorded. */
  receiptCertainty: string | null;
  feature: string | null;
  /** The check named by the attempt. It can outlive the check itself when a keyword is deleted. */
  rankCheckId: string | null;
  executionMode: string | null;
  identityTaskId: string | null;
  /** Records that may still act on this request, with whether each one is finished. */
  owners: {
    kind: "tracking_sample" | "suggestion" | "comparison";
    finished: boolean;
    /** When it began to wait for an answer (epoch ms), if it stopped there and holds no task. */
    waitingSince: number | null;
    /** The provider reported a cost to this owner, so the cost is not unknown. */
    priced: boolean;
  }[];
};

type DirectRequest = {
  state: string;
  input: Prisma.JsonObject;
  receipts: bigint;
  created_at: Date;
  rank_check_id: string | null;
  rank_status: string | null;
};

/** Far above every request timeout, so no live process can still wait for the answer. */
const ABANDONED_REQUEST_AGE_MS = 60 * 60000;

/** Expects the operation as `o` and its original attempt as `p`. */
export const directCloseoutProof = SQL.sql`jsonb_build_object(
  'receiptCertainty',(SELECT rr.body->'cost'->>'certainty' FROM metering_receipt rr
    WHERE rr.operation_pk=o.operation_pk ORDER BY rr.sequence DESC LIMIT 1),
  'feature',p.context->>'feature',
  'rankCheckId',p.context->>'rankCheckId',
  'executionMode',(SELECT i."executionMode" FROM provider_dispatch_identities i WHERE i."operationPk"=o.operation_pk),
  'identityTaskId',(SELECT i."queuedTaskId" FROM provider_dispatch_identities i WHERE i."operationPk"=o.operation_pk),
  'owners',COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',owner.kind,'finished',owner.finished,'waitingSince',owner.waiting_since,'priced',owner.priced)
      ORDER BY owner.kind,owner.finished,owner.priced) FROM (
    SELECT 'tracking_sample' AS kind,(s.dispatch='terminal' OR
      (s.dispatch='submission_unknown' AND s."providerTaskId" IS NULL)) AS finished,
      CASE WHEN s.dispatch='submission_started' AND s."providerTaskId" IS NULL
        THEN (extract(epoch FROM s."updatedAt")*1000)::bigint END AS waiting_since,
      s.receipt->>'amountUsd' IS NOT NULL AS priced
      FROM ai_tracking_samples s WHERE s."projectId"=o.input->'scope'->>'group' AND s."attemptId"=o.input->>'correlationId'
    UNION ALL
    SELECT 'suggestion',g.state IN ('completed','failed','cancelled','submission_unknown'),
      CASE WHEN g.state='submission_started' THEN (extract(epoch FROM g."updatedAt")*1000)::bigint END,
      g.receipt->>'amountUsd' IS NOT NULL
      FROM ai_tracking_suggestion_generations g WHERE g."projectId"=o.input->'scope'->>'group' AND g."attemptId"=o.input->>'correlationId'
    UNION ALL
    SELECT 'comparison',c."finishedAt" IS NOT NULL,NULL,false
      FROM provider_comparison_sides c WHERE c."projectId"=o.input->'scope'->>'group' AND o.operation_id=ANY(c."attemptIds")
  ) owner),'[]'::jsonb))`;

/** Returns why the request cannot be closed, or null when its end is proved. */
export function directCloseoutRefusal(row: DirectRequest, proof: DirectCloseoutProof, now: Date) {
  const unanswered = row.state === "dispatch_intended" && row.receipts === 0n;
  const unpriced = row.state === "pending" && proof.receiptCertainty === "unknown";
  if (!unanswered && !unpriced) return "the request has a settled or priced result";
  const operation = String(row.input.operation);
  if (proof.feature === "local_scan" || operation.startsWith("local_scan"))
    return "local scans keep their own custody and recovery";
  // A process that died while waiting leaves its owner in that state, and nothing moves it on.
  const abandoned = (since: number | null) =>
    since !== null && since <= now.getTime() - ABANDONED_REQUEST_AGE_MS;
  if (proof.owners.some((owner) => !owner.finished && !abandoned(owner.waitingSince)))
    return "its owner is still running";
  if (proof.owners.some((owner) => owner.priced))
    return "the provider reported its cost, which still has to be recorded";
  if (proof.rankCheckId) {
    if (proof.rankCheckId !== row.input.correlationId || proof.executionMode !== "live")
      return "the check did not send it as a live request";
    if (proof.identityTaskId) return "a queued task owns it";
    if (row.rank_check_id)
      return ["completed", "failed"].includes(row.rank_status ?? "")
        ? null
        : "its check is still running";
  }
  // A provider task may still complete; only a finished owner proves nobody is waiting for it.
  // Prompt tracking stores its feature instead of the endpoint, so it always needs its owner.
  const mayBeTask = operation.endsWith("task_post") || proof.feature === "ai_tracking";
  if (mayBeTask && !proof.owners.length)
    return "a provider task without its owner cannot be proved finished";
  return row.created_at.getTime() <= now.getTime() - ABANDONED_REQUEST_AGE_MS
    ? null
    : "it was sent less than an hour ago";
}

/** Freezes the records used as proof until the disposition commits. */
export async function lockDirectOwners(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  row: { operation_id: string; project: string; input: Prisma.JsonObject },
) {
  const correlation = String(row.input.correlationId ?? "");
  await tx.$queryRaw`SELECT id FROM ai_tracking_samples WHERE "projectId"=${row.project} AND "attemptId"=${correlation} ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM ai_tracking_suggestion_generations WHERE "projectId"=${row.project} AND "attemptId"=${correlation} ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM provider_comparison_sides WHERE "projectId"=${row.project} AND ${row.operation_id}=ANY("attemptIds") ORDER BY id FOR UPDATE`;
}
