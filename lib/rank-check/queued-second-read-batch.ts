import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { definitionWorkerInvocation } from "@/lib/measurement-definitions/worker-claim";
import {
  acknowledgeQueuedRankAttempt,
  captureRecoveryCandidate,
} from "@/lib/provider-evidence/recovery/capture";
import { settledQueuedCustomerPrice } from "@/lib/providers/execution-extension";
import { dataForSeoQueuedEstimate } from "@/lib/rank-check/queued-pricing";
import { resolveSerpDepth } from "@/lib/serp/constants";
import {
  claimQueuedPersistenceLease,
  transitionQueuedPersistenceLease,
} from "./queued-persistence-lease";
import { queuedSecondReadRemainder } from "./queued-second-read-consent";
import { sha256Hex } from "./sha256";

/** Leaves a held first read or a repeat task alone so a deadline cannot fail the check. */
export async function releaseQueuedReadAtDeadline(
  tx: Prisma.TransactionClient,
  task: { id: string; rankCheckId?: string; readOrdinal?: number },
  current: { persistenceLeaseOwner?: string | null; state: string },
  reason: string,
) {
  if (current.state === "awaiting_second_read") return true;
  if (task.readOrdinal !== 2) return false;
  if (current.state === "persisting" && current.persistenceLeaseOwner) {
    // A live lease belongs to a persister still working; never release it. An expired
    // lease means the persister died: claim it for cleanup, the same way a first-read
    // deadline does, so the first read is finalized as is and the child closes.
    const lease = await claimQueuedPersistenceLease(task.id, tx, "cleanup");
    if (!lease) return true;
    if (task.rankCheckId) {
      await captureRecoveryCandidate(tx, task.rankCheckId, { finishedAt: new Date() });
    }
    await transitionQueuedPersistenceLease(
      lease,
      ["persisting"],
      { error: reason, state: "deferred" },
      tx,
    );
    await acknowledgeQueuedRankAttempt(tx, task.id);
    return true;
  }
  if (task.rankCheckId) {
    await captureRecoveryCandidate(tx, task.rankCheckId, { finishedAt: new Date() });
  }
  await tx.queuedRankCheckTask.updateMany({
    data: {
      error: reason,
      persistenceLeaseExpiresAt: null,
      persistenceLeaseOwner: null,
      state: "deferred",
    },
    where: {
      id: task.id,
      state: current.state,
      ...(current.state === "persisting" ? { persistenceLeaseOwner: null } : {}),
    },
  });
  await acknowledgeQueuedRankAttempt(tx, task.id);
  return true;
}

/**
 * One child batch for every first read still waiting. A repeat that does not fit the retained
 * own-key limit is left waiting so the caller finalizes that first read unchanged.
 */
export async function prepareQueuedSecondReads(parentBatchId: string) {
  const existing = await prisma.queuedRankCheckBatch.findFirst({
    select: { createdAt: true, id: true },
    where: { parentBatchId },
  });
  if (existing) {
    return { childBatchId: existing.id, startedAt: existing.createdAt.toISOString() };
  }
  const parent = await prisma.queuedRankCheckBatch.findUnique({
    where: { id: parentBatchId },
  });
  if (!parent?.secondReadAllowed)
    return { childBatchId: null, startedAt: new Date().toISOString() };
  const waiting = await prisma.queuedRankCheckTask.findMany({
    include: {
      keyword: { select: { project: { select: { restoreAlteredSerpResults: true } }, text: true } },
      rankCheck: { select: { requestedDepth: true } },
    },
    where: { batchId: parent.id, state: "awaiting_second_read" },
  });
  const childBatchId = `qbatch_${sha256Hex(`${parent.id}:r2`).slice(0, 32)}`;
  const now = new Date();
  const ageMs = Math.max(1000, parent.queueDeadlineAt.getTime() - parent.createdAt.getTime());
  const selected: typeof waiting = [];
  for (const task of waiting) {
    if (await secondReadFits(parent, task)) selected.push(task);
  }
  if (selected.length === 0) return { childBatchId: null, startedAt: now.toISOString() };
  const invocation = definitionWorkerInvocation();
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM queued_rank_check_batches WHERE id=${parent.id} FOR UPDATE`;
    const raced = await tx.queuedRankCheckBatch.findFirst({
      select: { id: true },
      where: { parentBatchId: parent.id },
    });
    if (raced) return;
    await tx.queuedRankCheckBatch.create({
      data: {
        claimedAt: now,
        connectionId: parent.connectionId,
        credentialId: parent.credentialId,
        credentialKind: parent.credentialKind,
        id: childBatchId,
        parentBatchId: parent.id,
        priority: parent.priority,
        projectId: parent.projectId,
        provider: parent.provider,
        queueDeadlineAt: new Date(now.getTime() + ageMs),
        runId: parent.runId,
        source: parent.source,
        state: "prepared",
        trigger: parent.trigger,
      },
    });
    await tx.$executeRaw`UPDATE queued_rank_check_batches SET "definitionWorkflowId"=${invocation.workflowId},"definitionWorkflowRunId"=${invocation.workflowRunId} WHERE id=${childBatchId}`;
    for (const task of selected) {
      const taskId = `qtask_${sha256Hex(`${childBatchId}:${task.keywordId}:2`).slice(0, 32)}`;
      const executionKey = `queued-definition:${taskId}`;
      const bindingId = `qbind_${sha256Hex(taskId).slice(0, 32)}`;
      const source = await tx.measurementExecutionBinding.findFirst({
        select: { id: true },
        where: { queuedTaskId: task.id },
      });
      if (!source) continue;
      const stamped = await tx.$executeRaw`
        UPDATE rank_checks SET "workflowRunId"=${invocation.workflowRunId}
        WHERE id=${task.rankCheckId} AND status='running'
          AND "definitionWorkflowId"=${invocation.workflowId}`;
      if (stamped !== 1) continue;
      await tx.$executeRaw`SAVEPOINT second_read_binding`;
      try {
        await tx.queuedRankCheckTask.create({
          data: {
            batchId: childBatchId,
            firstReadTaskId: task.id,
            id: taskId,
            keywordId: task.keywordId,
            rankCheckId: task.rankCheckId,
            readOrdinal: 2,
            recoveryContextHash: task.recoveryContextHash,
            state: "prepared",
          },
        });
        await tx.$executeRaw`
          INSERT INTO measurement_execution_bindings (
            id,"projectId","keywordId","rankCheckId","executionKey","queuedTaskId",
            "targetRevisionId","policyRevisionId",owner,request,source
          )
          SELECT ${bindingId},"projectId","keywordId","rankCheckId",${executionKey},${taskId},
            "targetRevisionId","policyRevisionId",
            jsonb_set(jsonb_set(owner,'{executionKey}',to_jsonb(${executionKey}::text)),'{queuedTaskId}',to_jsonb(${taskId}::text)),
            request,source
          FROM measurement_execution_bindings
          WHERE "queuedTaskId"=${task.id}`;
        await tx.$executeRaw`RELEASE SAVEPOINT second_read_binding`;
      } catch (error) {
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT second_read_binding`;
        await tx.$executeRaw`RELEASE SAVEPOINT second_read_binding`;
        const message = error instanceof Error ? error.message : "";
        if (
          !/definition_binding_stale|definition_unavailable|definition_request_mismatch|definition_adapter_unavailable|definition_owner_mismatch/.test(
            message,
          )
        ) {
          throw error;
        }
      }
    }
  });
  const child = await prisma.queuedRankCheckBatch.findFirst({
    select: { createdAt: true, id: true, queueDeadlineAt: true },
    where: { id: childBatchId },
  });
  if (!child) return { childBatchId: null, startedAt: now.toISOString() };
  const tasks = await prisma.queuedRankCheckTask.count({ where: { batchId: child.id } });
  if (tasks === 0) {
    await prisma.queuedRankCheckBatch.delete({ where: { id: child.id } });
    return { childBatchId: null, startedAt: child.createdAt.toISOString() };
  }
  await prisma.queuedRankCheckBatch.update({
    data: { queueDeadlineAt: child.queueDeadlineAt },
    where: { id: parent.id },
  });
  return { childBatchId: child.id, startedAt: child.createdAt.toISOString() };
}

async function secondReadFits(
  parent: { priority: string },
  task: {
    costCents: Prisma.Decimal | null;
    id: string;
    keyword: { text: string; project: { restoreAlteredSerpResults: boolean } };
    rankCheck: { requestedDepth: number | null };
    rankCheckId: string;
  },
) {
  const quote = dataForSeoQueuedEstimate(
    parent.priority === "normal" ? "normal" : "high",
    resolveSerpDepth(task.rankCheck.requestedDepth ?? undefined),
    task.keyword.text,
    task.keyword.project.restoreAlteredSerpResults,
  );
  const left = await queuedSecondReadRemainder(
    task.rankCheckId,
    task.id,
    task.costCents,
    quote,
    settledQueuedCustomerPrice,
  );
  return left !== null;
}
