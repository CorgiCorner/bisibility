import "server-only";

import { prisma } from "@/lib/db/prisma";
import { RankCheckClosedBeforePersistenceError } from "./persistence-errors";
import {
  type QueuedPersistenceLease,
  transitionQueuedPersistenceLease,
} from "./queued-persistence-lease";
import {
  queuedResultReleaseTransactionOptions,
  queuedResultTransactionOptions,
} from "./queued-result-attempt";
import { ACTIVE_QUEUED_TASK_STATES, queuedTaskStateForRankCheck } from "./queued-state";

/** A check closed by another path keeps the held task in that same terminal state. */
export async function alignHeldTaskWithClosedCheck(taskId: string, rankCheckId: string) {
  const check = await prisma.rankCheck.findUnique({
    select: { status: true },
    where: { id: rankCheckId },
  });
  const state = queuedTaskStateForRankCheck(check?.status ?? "");
  if (!state) throw new RankCheckClosedBeforePersistenceError();
  await prisma.queuedRankCheckTask.updateMany({
    data: { state },
    where: { id: taskId, state: "awaiting_second_read" },
  });
}

export async function reconcileTaskWithRankCheck(lease: QueuedPersistenceLease) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.queuedRankCheckTask.findUniqueOrThrow({
      select: { rankCheck: { select: { status: true } }, state: true },
      where: { id: lease.taskId },
    });
    const state = queuedTaskStateForRankCheck(task.rankCheck.status);
    if (!state) return task.state;
    return transitionQueuedPersistenceLease(lease, ACTIVE_QUEUED_TASK_STATES, { state }, tx);
  }, queuedResultTransactionOptions);
}

export async function transitionLease(
  lease: QueuedPersistenceLease,
  data: { error?: string | null; state: string },
  transactionOptions = queuedResultTransactionOptions,
) {
  return prisma.$transaction(
    (tx) => transitionQueuedPersistenceLease(lease, ["persisting"], data, tx),
    transactionOptions,
  );
}

export async function releaseAbortedLease(
  task: { error: string | null },
  lease: QueuedPersistenceLease,
) {
  await transitionLease(
    lease,
    { state: task.error ? "provider_failed" : "ready" },
    queuedResultReleaseTransactionOptions,
  );
}
