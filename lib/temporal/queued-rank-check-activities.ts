import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { ClaimedRankCheckGroup } from "../rank-check/dispatcher-types";
import { persistQueuedRefusal } from "../rank-check/queued-account-observation";
import {
  finalizeAwaitingQueuedReads,
  finalizeHeldQueuedRead,
} from "../rank-check/queued-held-read";
import { inspectQueuedRankCheckBatch } from "../rank-check/queued-inspect";
import {
  deferQueuedRankCheckBatch,
  finalizeQueuedBatchState,
  queuedBatchProgress,
} from "../rank-check/queued-lifecycle";
import { authorizeQueuedRankCheckBatch } from "../rank-check/queued-mode";
import { prepareQueuedRankCheckBatch } from "../rank-check/queued-prepare";
import type { QueuedRefusalProof } from "../rank-check/queued-refusal-contract";
import { persistReadyQueuedRankCheckTasks } from "../rank-check/queued-results";
import { queuedRankCheckRoute } from "../rank-check/queued-routing";
import { prepareQueuedSecondReads } from "../rank-check/queued-second-read-batch";
import { submitQueuedRankCheckBatch } from "../rank-check/queued-submit";
import {
  QUEUED_INSPECTION_ACTIVITY_HEARTBEAT_MS,
  QUEUED_RESULT_ACTIVITY_HEARTBEAT_MS,
  QUEUED_RESULT_ACTIVITY_START_TO_CLOSE_MS,
} from "../rank-check/queued-timeouts";
import { heartbeatingActivity } from "./heartbeating-activity";
import type { QueuedRankCheckWorkflowInput } from "./queued-rank-check-contract";

export function planQueuedRankCheckGroupActivity(group: ClaimedRankCheckGroup) {
  return queuedRankCheckRoute(group);
}

export function authorizeQueuedRankCheckBatchActivity(input: { batchId: string }) {
  return authorizeQueuedRankCheckBatch(input.batchId);
}

export async function prepareQueuedRankCheckBatchActivity(
  input: QueuedRankCheckWorkflowInput & { batchId: string; workflowRunId: string },
) {
  const authorization = await authorizeQueuedRankCheckBatch(input.batchId);
  if (!authorization.allowPrepare) {
    return {
      batchId: input.batchId,
      maxQueueAgeSeconds: 1,
      persisted: false,
      pollIntervalSeconds: 1,
      startedAt: new Date().toISOString(),
      state: "deferred",
    };
  }
  return prepareQueuedRankCheckBatch(input);
}

export function persistQueuedRefusalActivity(input: QueuedRefusalProof) {
  return persistQueuedRefusal(input);
}

export function submitQueuedRankCheckBatchActivity(input: { batchId: string }) {
  return submitQueuedRankCheckBatch(input.batchId);
}

export async function prepareQueuedSecondReadsActivity(input: { batchId: string }) {
  const prepared = await prepareQueuedSecondReads(input.batchId);
  if (prepared.childBatchId) await finalizeReadsLeftBehind(input.batchId, prepared.childBatchId);
  return prepared;
}

async function finalizeReadsLeftBehind(parentBatchId: string, childBatchId: string) {
  const sent = new Set(
    (
      await prisma.queuedRankCheckTask.findMany({
        select: { firstReadTaskId: true },
        where: { batchId: childBatchId },
      })
    ).map((task) => task.firstReadTaskId),
  );
  const waiting = await prisma.queuedRankCheckTask.findMany({
    select: { id: true },
    where: { batchId: parentBatchId, state: "awaiting_second_read" },
  });
  for (const task of waiting) {
    if (!sent.has(task.id)) await finalizeHeldQueuedRead(task.id);
  }
}

export async function finalizeAwaitingQueuedReadsActivity(input: { batchId: string }) {
  await finalizeAwaitingQueuedReads(input.batchId);
  return finalizeQueuedBatchState(input.batchId);
}

type InspectQueuedRankCheckBatch = typeof inspectQueuedRankCheckBatch;

export function createInspectQueuedRankCheckBatchActivity(
  inspect: InspectQueuedRankCheckBatch = inspectQueuedRankCheckBatch,
  authorize: typeof authorizeQueuedRankCheckBatch = authorizeQueuedRankCheckBatch,
) {
  return async function inspectQueuedRankCheckBatchActivity(input: {
    batchId: string;
    deadlineAt: string;
  }) {
    const authorization = await authorize(input.batchId);
    if (!authorization.allowPaidRetrieval) {
      return {
        ambiguous: 0,
        deadlineReached: true,
        pending: authorization.existingState ? 1 : 0,
        ready: 0,
        state: authorization.existingState ?? "deferred",
        terminal: 0,
      };
    }
    return heartbeatingActivity(
      {
        details: { batchId: input.batchId, phase: "provider-inspection" },
        heartbeatMs: QUEUED_INSPECTION_ACTIVITY_HEARTBEAT_MS,
      },
      (signal) =>
        inspect(input.batchId, {
          deadlineAt: new Date(input.deadlineAt),
          signal,
        }),
    );
  };
}

export const inspectQueuedRankCheckBatchActivity = createInspectQueuedRankCheckBatchActivity();

export async function persistReadyQueuedRankCheckTasksActivity(input: {
  batchId: string;
  deadlineAt: string;
  secondRead?: boolean;
}) {
  const startedAt = Date.now();
  const authorization = await authorizeQueuedRankCheckBatch(input.batchId);
  if (!authorization.allowPaidRetrieval) {
    return deferQueuedRankCheckBatch(
      input.batchId,
      `Queued result retrieval is disabled in ${authorization.mode} scheduler mode.`,
    );
  }
  return heartbeatingActivity(
    {
      details: { batchId: input.batchId, phase: "result-persistence" },
      heartbeatMs: QUEUED_RESULT_ACTIVITY_HEARTBEAT_MS,
    },
    (signal) =>
      persistReadyQueuedRankCheckTasks(input.batchId, {
        activityDeadlineAt: new Date(startedAt + QUEUED_RESULT_ACTIVITY_START_TO_CLOSE_MS),
        deadlineAt: new Date(input.deadlineAt),
        ...(input.secondRead ? { secondRead: true } : {}),
        signal,
      }),
  );
}

export function timeoutQueuedRankCheckBatchActivity(input: { batchId: string; reason: string }) {
  return deferQueuedRankCheckBatch(input.batchId, input.reason);
}

export function queuedRankCheckBatchProgressActivity(input: { batchId: string }) {
  return queuedBatchProgress(input.batchId);
}
