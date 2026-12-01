import "server-only";

import { prisma } from "@/lib/db/prisma";
import { ownAdmission } from "@/lib/provider-usage/admission-extension";
import { resolveProviderCredentials } from "@/lib/providers/credentials";
import { recoverQueuedDeploymentExecution } from "@/lib/providers/execution-extension";
import { DataForSeoError } from "@/lib/providers/serp/dataforseo-errors";
import {
  legacyDataForSeoQueuedTaskTag,
  readyDataForSeoQueuedTasks,
} from "@/lib/providers/serp/dataforseo-queued";
import { finalizeQueuedBatchState } from "./queued-lifecycle";
import { queuedRankCheckModeAuthorization } from "./queued-mode";
import { pollDataForSeoQueue } from "./queued-provider-poll";
import { ACTIVE_QUEUED_BATCH_STATES } from "./queued-state";
import { inspectQueuedTaskGetFallback } from "./queued-task-get-fallback";
import { rankCheckSchedulerMode } from "./scheduler-mode";

const ACTIVE_STATES = ["ambiguous", "prepared", "ready", "submitting", "submitted"] as const;
type QueuedInspectionOptions = {
  deadlineAt?: Date;
  signal?: AbortSignal;
};

function inspectionCounts(states: Array<{ state: string }>) {
  const count = (matches: string[]) => states.filter((task) => matches.includes(task.state)).length;
  return {
    ambiguous: count(["ambiguous", "submitting"]),
    awaitingSecondRead: count(["awaiting_second_read"]),
    pending: count(["prepared", "submitted"]),
    ready: count(["persisting", "provider_failed", "ready"]),
    terminal: count(["completed", "deferred", "failed"]),
  };
}

async function failUnrecoverableTasks(batchId: string, reason: string) {
  await prisma.$transaction([
    prisma.queuedRankCheckTask.updateMany({
      data: { error: reason, state: "provider_failed" },
      where: {
        batchId,
        state: { in: ["ambiguous", "submitting", "submitted"] },
      },
    }),
    prisma.queuedRankCheckBatch.updateMany({
      data: { error: reason, state: "ready" },
      where: { id: batchId, state: { in: ACTIVE_QUEUED_BATCH_STATES } },
    }),
  ]);
}

export async function inspectQueuedRankCheckBatch(
  batchId: string,
  options: QueuedInspectionOptions = {},
) {
  let deadlineReached = false;
  const batch = await prisma.queuedRankCheckBatch.findUniqueOrThrow({
    include: {
      connection: true,
      tasks: { orderBy: { id: "asc" }, select: { id: true, providerTag: true, state: true } },
    },
    where: { id: batchId },
  });
  const authorization = queuedRankCheckModeAuthorization(rankCheckSchedulerMode(), batch.state);
  const hostedTag = batch.tasks.some((task) => task.providerTag?.includes(";cs=hosted;"));
  const hosted = hostedTag || batch.connection?.credentialSource === "hosted";
  const recovery = hosted ? await recoverQueuedDeploymentExecution(batchId) : null;
  if (hostedTag && !recovery) throw new Error("Queued hosted execution is unavailable.");
  await recovery?.reconcile();
  const inspectedTasks = recovery
    ? await prisma.queuedRankCheckTask.findMany({
        orderBy: { id: "asc" },
        select: { id: true, providerTag: true, state: true },
        where: { batchId },
      })
    : batch.tasks;
  if (
    authorization.allowPaidRetrieval &&
    ACTIVE_STATES.includes(batch.state as (typeof ACTIVE_STATES)[number])
  ) {
    const byTag = new Map(
      inspectedTasks
        .filter((task) => ["ambiguous", "submitting", "submitted"].includes(task.state))
        .map((task) => [task.providerTag ?? legacyDataForSeoQueuedTaskTag(task.id), task.id]),
    );
    if (byTag.size > 0 && (!hosted || recovery)) {
      if (!batch.connection && !recovery) {
        await failUnrecoverableTasks(
          batchId,
          "DataForSEO connection was removed during queued result recovery.",
        );
      } else {
        if (!recovery && batch.connection)
          await ownAdmission.assertRetrieval(prisma, batch.connection.id, [...byTag.values()]);
        const credentials =
          recovery?.credentials ??
          resolveProviderCredentials("dataforseo", batch.connection?.credentialsEncrypted);
        const polled = await pollDataForSeoQueue(
          credentials,
          batch.projectId,
          () =>
            readyDataForSeoQueuedTasks(credentials, new Set(byTag.keys()), {
              signal: options.signal,
            }),
          { deadlineAt: options.deadlineAt },
        ).catch(async (error) => {
          if (options.signal?.aborted) throw options.signal.reason ?? error;
          if (!(error instanceof DataForSeoError)) throw error;
          await failUnrecoverableTasks(batchId, error.message);
          return { status: "pending" as const };
        });
        if (polled.status === "deadline_reached") {
          deadlineReached = true;
        } else if (polled.status === "ready") {
          for (const task of polled.value) {
            const id = byTag.get(task.tag);
            if (id) await recovery?.bindReadyTask(id, task.tag, task.providerTaskId);
          }
          await prisma.$transaction(async (tx) => {
            for (const task of polled.value) {
              const id = byTag.get(task.tag);
              if (!id) continue;
              await tx.queuedRankCheckTask.updateMany({
                data: { error: null, providerTaskId: task.providerTaskId, state: "ready" },
                where: {
                  id,
                  state: { in: ["ambiguous", "submitting", "submitted"] },
                },
              });
            }
          });
        }
        if (polled.status === "ready") {
          const readyIds = polled.value.flatMap((task) => {
            const id = byTag.get(task.tag);
            return id ? [id] : [];
          });
          const fallback = await inspectQueuedTaskGetFallback({
            batchId,
            projectId: batch.projectId,
            credentials,
            recovery,
            readyIds,
            deadlineAt: options.deadlineAt,
            signal: options.signal,
          });
          if (fallback === "deadline_reached") deadlineReached = true;
        }
      }
    }
  }

  const tasks = await prisma.queuedRankCheckTask.findMany({
    select: { state: true },
    where: { batchId },
  });
  const counts = inspectionCounts(tasks);
  if (counts.pending + counts.ambiguous + counts.ready === 0) {
    const progress = await finalizeQueuedBatchState(batchId);
    await recovery?.finish();
    return { ...counts, deadlineReached, state: progress.state };
  }
  const state = counts.ready > 0 ? "ready" : counts.ambiguous > 0 ? "ambiguous" : batch.state;
  let authoritativeState = state;
  if (state !== batch.state) {
    const changed = await prisma.queuedRankCheckBatch.updateMany({
      data: { state },
      where: { id: batchId, state: batch.state },
    });
    if (changed.count === 0) {
      const authoritative = await prisma.queuedRankCheckBatch.findUniqueOrThrow({
        select: { state: true },
        where: { id: batchId },
      });
      authoritativeState = authoritative.state;
    }
  }
  return { ...counts, deadlineReached, state: authoritativeState };
}
