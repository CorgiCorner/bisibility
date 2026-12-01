// Temporal sandbox module: imports only deterministic workflow packages and types.
import { proxyActivities, workflowInfo } from "@temporalio/workflow";
import type {
  QueuedBatchProgress,
  QueuedRankCheckWorkflowInput,
} from "./queued-rank-check-contract";

export function heldReadProgress(inspection: {
  awaitingSecondRead?: number;
  state: string;
  terminal: number;
}): QueuedBatchProgress {
  return {
    ...(inspection.awaitingSecondRead ? { awaitingSecondRead: inspection.awaitingSecondRead } : {}),
    completed: inspection.terminal,
    failed: 0,
    pending: 0,
    state: inspection.state,
  };
}

export function queuedContinuation<T extends QueuedRankCheckWorkflowInput>(
  input: T,
  batchId: string,
  polls: number,
  startedAt: string,
  allowSecondRead: boolean,
): T {
  return {
    ...input,
    batchId,
    polls,
    startedAt,
    ...(allowSecondRead ? { secondReadAllowed: true } : {}),
  };
}

export const QUEUED_SECOND_READ_PATCH = "queued-second-read-v1";

/** A continued run without the flag stays on one read, even when the patch marker is new. */
export function queuedSecondReadAllowed(
  patchOn: boolean,
  input: { polls?: number; secondReadAllowed?: boolean; secondReadPhase?: boolean },
  prepared: { secondReadAllowed?: boolean },
) {
  if (!patchOn || input.secondReadPhase) return false;
  return input.polls == null
    ? prepared.secondReadAllowed === true
    : input.secondReadAllowed === true;
}

type SecondReadActivities = {
  finalizeAwaitingQueuedReadsActivity(input: { batchId: string }): Promise<QueuedBatchProgress>;
  prepareQueuedSecondReadsActivity(input: {
    batchId: string;
  }): Promise<{ childBatchId: string | null; startedAt: string }>;
};

const { finalizeAwaitingQueuedReadsActivity, prepareQueuedSecondReadsActivity } =
  proxyActivities<SecondReadActivities>({
    retry: {
      backoffCoefficient: 2,
      initialInterval: "5 seconds",
      maximumAttempts: 3,
      maximumInterval: "30 seconds",
    },
    startToCloseTimeout: "1 minute",
  });

export async function finishQueuedSecondRead(
  input: QueuedRankCheckWorkflowInput,
  progress: QueuedBatchProgress,
  allowSecondRead: boolean,
  run: (input: QueuedRankCheckWorkflowInput) => Promise<QueuedBatchProgress>,
  batchId = input.batchId ?? workflowInfo().workflowId,
) {
  if (input.secondReadPhase && input.parentBatchId) {
    return finalizeAwaitingQueuedReadsActivity({ batchId: input.parentBatchId });
  }
  if (!allowSecondRead || (progress.awaitingSecondRead ?? 0) === 0) return progress;
  const prepared = await prepareQueuedSecondReadsActivity({ batchId });
  if (!prepared.childBatchId) return finalizeAwaitingQueuedReadsActivity({ batchId });
  await run({
    ...input,
    batchId: prepared.childBatchId,
    parentBatchId: batchId,
    polls: 0,
    secondReadPhase: true,
    startedAt: prepared.startedAt,
  });
  return finalizeAwaitingQueuedReadsActivity({ batchId });
}
