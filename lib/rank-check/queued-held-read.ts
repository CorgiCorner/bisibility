import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { keywordMembershipSchedule } from "@/lib/keywords/schedule-membership";
import { acknowledgeQueuedRankAttempt } from "@/lib/provider-evidence/recovery/capture";
import { dataForSeoQueuedTaskTag } from "@/lib/providers/serp/dataforseo-queued";
import { rankCheckCostCents } from "@/lib/rank-check/cost";
import { CURRENT_RANK_NORMALIZATION_VERSION } from "@/lib/rank-check/normalization-version";
import { RankCheckClosedBeforePersistenceError } from "@/lib/rank-check/persistence-errors";
import { queuedBatchAttribution } from "@/lib/rank-check/queued-attribution";
import {
  assertQueuedPersistenceLease,
  type QueuedPersistenceLease,
  transitionQueuedPersistenceLease,
} from "@/lib/rank-check/queued-persistence-lease";
import { queuedResultTransactionOptions } from "@/lib/rank-check/queued-result-attempt";
import { terminalizeLease } from "@/lib/rank-check/queued-result-finalization";
import { loadQueuedTask, type QueuedTask } from "@/lib/rank-check/queued-results-load";
import { persistFailedRankCheck, persistRankCheck } from "@/lib/rank-check/runner";
import type { RankCheckRunResult } from "@/lib/rank-check/runner-result";
import { computeNextCheckAt } from "@/lib/rank-check/schedule";
import { resolveSerpDepth } from "@/lib/serp/constants";
import { alignHeldTaskWithClosedCheck } from "./queued-results-lease";
import { finalizeQueuedSourceEvidence } from "./queued-source-retention";

export { releaseQueuedReadAtDeadline } from "./queued-second-read-batch";

import {
  type HeldQueuedRead,
  parseHeldQueuedRead,
  queuedReadCost,
  winningQueuedRead,
} from "./queued-second-read";
import type { RankReadsSummary } from "./second-read";

function asObservation(value: unknown): RankCheckRunResult["rankCheck"]["observation"] {
  return (value ?? null) as RankCheckRunResult["rankCheck"]["observation"];
}

function asRanks(value: unknown): RankCheckRunResult["rankCheck"]["organicRanks"] {
  return (value ?? null) as RankCheckRunResult["rankCheck"]["organicRanks"];
}

function rawWithReads(raw: unknown, reads: RankReadsSummary | null): Prisma.InputJsonObject | null {
  const base =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};
  if (reads) base.rank_reads = reads;
  return Object.keys(base).length > 0 ? (base as Prisma.InputJsonObject) : null;
}

async function closeHeldTask(taskId: string, state: "completed" | "failed") {
  return async (tx: Prisma.TransactionClient) => {
    const changed = await tx.queuedRankCheckTask.updateMany({
      data: { state },
      where: { id: taskId, state: "awaiting_second_read" },
    });
    if (changed.count !== 1) throw new RankCheckClosedBeforePersistenceError();
    await finalizeQueuedSourceEvidence(tx, taskId, state);
    await acknowledgeQueuedRankAttempt(tx, taskId);
  };
}

export async function saveHeldRead(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  held: HeldQueuedRead,
) {
  await prisma.$transaction(async (tx) => {
    await assertQueuedPersistenceLease(tx, lease);
    await tx.queuedRankCheckTask.update({
      data: {
        costCents: held.costCents,
        readSnapshot: JSON.parse(JSON.stringify(held)) as Prisma.InputJsonValue,
      },
      where: { id: task.id },
    });
    await transitionQueuedPersistenceLease(
      lease,
      ["persisting"],
      { state: "awaiting_second_read" },
      tx,
    );
    await acknowledgeQueuedRankAttempt(tx, task.id);
  }, queuedResultTransactionOptions);
}

async function writeQueuedRead(
  task: QueuedTask,
  held: HeldQueuedRead,
  costCents: number | null,
  reads: RankReadsSummary | null,
  persistenceFinalize: (tx: Prisma.TransactionClient) => Promise<void>,
  providerRequestId: string | null,
) {
  const checkedAt = new Date(held.checkedAt);
  const schedule = keywordMembershipSchedule(
    task.keyword.checkSchedule,
    task.keyword.id,
    task.keyword.project.defaults?.timezone ?? "UTC",
    checkedAt,
  );
  const binding = await prisma.measurementExecutionBinding.findFirst({
    select: { id: true },
    where: { queuedTaskId: task.id },
  });
  const origin = queuedBatchAttribution(task.batch);
  await persistRankCheck(
    {
      attempts: [],
      connectionId: task.batch.connectionId ?? undefined,
      existingRankCheckId: task.rankCheckId,
      expectedUrlAtCheck: task.keyword.targetUrl,
      hasDefaults: Boolean(task.keyword.project.defaults),
      hasSchedule: Boolean(task.keyword.schedule),
      keywordId: task.keyword.id,
      keywordPublicId: task.keyword.publicId,
      keywordTargetUrl: task.keyword.targetUrl,
      predecessorRankCheckId: held.predecessorRankCheckId,
      persistenceFinalize,
      previousRankingUrl: held.previousRankingUrl ?? null,
      previousRaw: held.previousRaw as Prisma.JsonValue | undefined,
      projectId: task.keyword.projectId,
      providerRequestId: providerRequestId ?? undefined,
      providerUsage: {
        context: {
          correlationId: task.id,
          feature: "rank_check",
          projectId: task.keyword.projectId,
          source: origin.source,
          trigger: origin.trigger,
        },
        ...(origin.credential ? { credential: origin.credential } : {}),
        tag: task.providerTag ?? dataForSeoQueuedTaskTag(task.id),
      },
      queuedTaskId: task.id,
      transactionOptions: queuedResultTransactionOptions,
    },
    {
      comparisonAllowed: held.comparisonAllowed,
      definitionBindingId: binding?.id,
      providerCostCents: held.providerCostCents ?? undefined,
      rankCheck: {
        billingUnits: 1,
        checkedAt,
        costCents: rankCheckCostCents(costCents),
        estimatedCostCents: null,
        keywordId: task.keyword.id,
        normalizationVersion: CURRENT_RANK_NORMALIZATION_VERSION,
        observation: asObservation(held.observation),
        organicRanks: asRanks(held.organicRanks),
        position: held.position,
        previousPosition: held.previousPosition,
        provider: "dataforseo",
        rankingUrl: held.rankingUrl,
        raw: rawWithReads(held.raw, reads),
        requestedDepth: resolveSerpDepth(held.requestedDepth),
      },
      recoveryContextHash: task.recoveryContextHash ?? undefined,
      scheduleUpdate: {
        lastCheckedAt: checkedAt,
        nextCheckAt: computeNextCheckAt(schedule, checkedAt, task.keyword.id),
      },
    },
  );
}

/** Closes a first read that will not be repeated, or whose repeat did not replace it. */
export async function finalizeHeldQueuedRead(
  taskId: string,
  extra?: { costCents: number | null; failed: boolean },
) {
  const current = await prisma.queuedRankCheckTask.findUnique({
    select: { state: true },
    where: { id: taskId },
  });
  if (current?.state !== "awaiting_second_read") return;
  const task = await loadQueuedTask(taskId);
  const held = parseHeldQueuedRead(task.readSnapshot);
  if (!held) return;
  const reads: RankReadsSummary | null = extra
    ? { positions: [held.position, null], reason: held.reason, secondRead: "failed" }
    : null;
  const cost = extra ? queuedReadCost(held.costCents, extra.costCents) : held.costCents;
  try {
    if (held.kind === "failure" && (!extra || extra.failed)) {
      await persistFailedRankCheck({
        attempts: [
          { message: held.message ?? "DataForSEO queued result failed.", provider: "dataforseo" },
        ],
        checkedAt: new Date(held.checkedAt),
        connectionId: task.batch.connectionId ?? undefined,
        error: held.message ?? "DataForSEO queued result failed.",
        existingRankCheckId: task.rankCheckId,
        keywordId: task.keyword.id,
        keywordPublicId: task.keyword.publicId,
        keywordText: task.keyword.text,
        persistenceFinalize: await closeHeldTask(task.id, "failed"),
        previousPosition: held.previousPosition,
        projectDomain: task.keyword.project.domain ?? "",
        projectId: task.keyword.projectId,
        provider: "dataforseo",
        providerCostCents: cost ?? undefined,
        raw: rawWithReads(held.raw, reads) ?? undefined,
        requestedDepth: resolveSerpDepth(held.requestedDepth),
        transactionOptions: queuedResultTransactionOptions,
      });
      return;
    }
    await writeQueuedRead(
      task,
      held,
      cost,
      reads,
      await closeHeldTask(task.id, "completed"),
      task.providerTaskId,
    );
  } catch (error) {
    if (!(error instanceof RankCheckClosedBeforePersistenceError)) throw error;
    await alignHeldTaskWithClosedCheck(taskId, task.rankCheckId);
  }
}

export async function completeQueuedSecondRead(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  second: HeldQueuedRead,
) {
  const first = task.firstReadTaskId
    ? await prisma.queuedRankCheckTask.findUnique({ where: { id: task.firstReadTaskId } })
    : null;
  const held = parseHeldQueuedRead(first?.readSnapshot);
  const winner = held && held.kind === "result" ? winningQueuedRead(held, second) : second;
  const reads: RankReadsSummary | null = held
    ? { positions: [held.position, second.position], reason: held.reason, secondRead: "completed" }
    : null;
  const cost = queuedReadCost(held?.costCents ?? null, second.costCents);
  const providerCost = queuedReadCost(held?.providerCostCents ?? null, second.providerCostCents);
  await writeQueuedRead(
    task,
    { ...winner, costCents: cost, providerCostCents: providerCost },
    cost,
    reads,
    async (tx) => {
      await terminalizeLease(lease, "completed")(tx);
      if (!first) return;
      await tx.queuedRankCheckTask.updateMany({
        data: { state: "completed" },
        where: { id: first.id, state: "awaiting_second_read" },
      });
    },
    winner === second ? task.providerTaskId : (first?.providerTaskId ?? task.providerTaskId),
  );
}

export async function absorbQueuedSecondReadFailure(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  message: string,
  costCents: number | undefined,
) {
  if (task.readOrdinal !== 2 || !task.firstReadTaskId) return false;
  await transitionQueuedPersistenceLease(lease, ["persisting"], {
    error: message,
    state: "failed",
  });
  await finalizeHeldQueuedRead(task.firstReadTaskId, {
    costCents: costCents ?? null,
    failed: true,
  });
  return true;
}

export async function finalizeAwaitingQueuedReads(batchId: string) {
  const waiting = await prisma.queuedRankCheckTask.findMany({
    select: { id: true },
    where: { batchId, state: "awaiting_second_read" },
  });
  for (const task of waiting) {
    const child = await prisma.queuedRankCheckTask.findFirst({
      select: { costCents: true, providerTaskId: true },
      where: { firstReadTaskId: task.id },
    });
    await finalizeHeldQueuedRead(
      task.id,
      child?.providerTaskId
        ? { costCents: child.costCents == null ? null : Number(child.costCents), failed: true }
        : undefined,
    );
  }
}
