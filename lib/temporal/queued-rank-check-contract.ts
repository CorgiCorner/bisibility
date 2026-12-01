import type { QueuedRankCheckBatchInput } from "../rank-check/queued-batches";

export type QueuedRankCheckWorkflowInput = QueuedRankCheckBatchInput & {
  batchId?: string;
  parentBatchId?: string;
  polls?: number;
  preflightDeferredReason?: string;
  runItemIds?: string[];
  secondReadAllowed?: boolean;
  secondReadPhase?: boolean;
  startedAt?: string;
};

export type QueuedBatchProgress = {
  awaitingSecondRead?: number;
  completed: number;
  failed: number;
  pending: number;
  state: string;
};

export type PreparedQueuedBatch = {
  batchId: string;
  maxQueueAgeSeconds: number;
  persisted?: boolean;
  pollIntervalSeconds: number;
  secondReadAllowed?: boolean;
  startedAt: string;
  state: string;
};

export type QueuedBatchInspection = {
  ambiguous: number;
  awaitingSecondRead?: number;
  deadlineReached: boolean;
  pending: number;
  ready: number;
  state: string;
  terminal: number;
};
