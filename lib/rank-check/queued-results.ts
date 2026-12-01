import {
  persistProviderFailure,
  queuedFailureOutcome,
} from "@/lib/rank-check/queued-results-failure";
import { persistQueuedBatchTasks } from "./queued-result-batch";
import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { chargedProviderCostCents, providerErrorCodeFromError } from "@/lib/providers/call-error";
import { DataForSeoError } from "@/lib/providers/serp/dataforseo-errors";
import {
  DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS,
  dataForSeoOrganicDecision,
  dataForSeoRawPayload,
  dataForSeoResponseCostCents,
} from "@/lib/providers/serp/dataforseo-payload";
import { requireDeterminateOrganicResult } from "@/lib/providers/serp/payload-contract-error";
import { UnresolvedRedirectError } from "@/lib/providers/serp/unresolved-redirect-error";
import { isProviderAdmissionRefusal } from "@/lib/providers/usage";
import { rankCheckCostCents } from "@/lib/rank-check/cost";
import { RankCheckClosedBeforePersistenceError } from "@/lib/rank-check/persistence-errors";
import {
  explicitQueuedGetCostCents,
  queuedHostedRecovery,
} from "@/lib/rank-check/queued-hosted-results";
import { recoverOwnQueuedResult } from "@/lib/rank-check/queued-own-usage";
import type { QueuedPersistenceLease } from "@/lib/rank-check/queued-persistence-lease";
import {
  type QueuedResultAttemptOptions,
  QueuedResultDeadlineReachedError,
  queuedResultAttemptSignal,
  throwIfQueuedResultAborted,
} from "@/lib/rank-check/queued-result-attempt";
import { claimQueuedResultTask } from "@/lib/rank-check/queued-result-finalization";
import {
  reconcileTaskWithRankCheck,
  releaseAbortedLease,
  transitionLease,
} from "@/lib/rank-check/queued-results-lease";
import type { QueuedTask } from "@/lib/rank-check/queued-results-load";
import { absorbQueuedSecondReadFailure } from "./queued-held-read";
import { queuedPartialResult } from "./queued-partial-result";
import { commitQueuedProviderResult, holdFailedQueuedFirstRead } from "./queued-result-commit";
import { QueuedSourceEvidenceError } from "./queued-source-evidence";
import { collectQueuedSource, requiredQueuedDefinition } from "./queued-source-result";
import { isProviderThrottleError } from "./runner-support";

async function persistProviderResult(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  signal: AbortSignal,
  options: QueuedResultAttemptOptions,
) {
  if (!task.providerTaskId) throw new Error("Queued provider task is missing its id.");
  const collected = await collectQueuedSource(task, lease, signal, options);
  if (collected === "pending") return collected;
  const { connection, recovery, own, data, providerTask, items, resolution } = collected;
  const terminalCostCents =
    recovery || own
      ? explicitQueuedGetCostCents(data, task.providerTaskId)
      : dataForSeoResponseCostCents(data);
  if ((recovery || own) && terminalCostCents === null) return "pending";
  const partialDefinition =
    providerTask.status_code === 40106 ? requiredQueuedDefinition(collected.definition) : null;
  const partial =
    providerTask && partialDefinition
      ? queuedPartialResult(
          providerTask,
          partialDefinition.request.domain,
          partialDefinition.request.depth,
          items,
        )
      : null;
  const providerFailed =
    !partial?.accountingSuccess &&
    (!providerTask ||
      (providerTask.status_code !== 20000 &&
        providerTask.status_code !== DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS));
  if (own) await recoverOwnQueuedResult(task, data, providerFailed);
  const frozenCost = recovery
    ? await recovery.settleTask(task.id, {
        cached: false,
        costCents: terminalCostCents,
        failed: providerFailed,
        providerRequestId: task.providerTaskId,
        quantity: 1,
      })
    : null;
  if (recovery && frozenCost === null) return "pending";
  // Usage is settled first: a result that could not be retained still fails its check cleanly.
  if (collected.evidenceFailure) throw collected.evidenceFailure;
  const decide = () => {
    const { request } = requiredQueuedDefinition(collected.definition);
    return partial?.decision ?? dataForSeoOrganicDecision(items, request.domain, request.depth);
  };
  if (
    resolution?.resolutions.some((row) => row.status === "unresolved") &&
    decide().outcome === "indeterminate"
  )
    throw new UnresolvedRedirectError(terminalCostCents, {
      redirect_resolutions: resolution.resolutions,
    } as unknown as Prisma.InputJsonObject);
  if ((!partial?.success && providerFailed) || !providerTask) {
    throw new DataForSeoError(
      partial?.error ?? providerTask?.status_message ?? "DataForSEO queued result was unavailable.",
      false,
      undefined,
      terminalCostCents === 0 ? 0 : terminalCostCents,
    );
  }
  const decision = requireDeterminateOrganicResult("DataForSEO", decide());
  const reportedCost = recovery
    ? frozenCost
    : terminalCostCents !== null && terminalCostCents > 0
      ? terminalCostCents
      : task.costCents === null
        ? null
        : Number(task.costCents);
  const rawPayload = dataForSeoRawPayload(items, decision, data);
  const raw = {
    ...rawPayload,
    ...(resolution ? { redirect_resolutions: resolution.resolutions } : {}),
  } as unknown as Prisma.InputJsonObject;
  return commitQueuedProviderResult(task, lease, options, {
    connectionId: connection.id,
    costCents: rankCheckCostCents(reportedCost),
    decision,
    definition: requiredQueuedDefinition(collected.definition),
    items,
    providerTask,
    raw,
    reportedCost,
  });
}

async function persistTask(taskId: string, options: QueuedResultAttemptOptions) {
  const claimed = await claimQueuedResultTask(taskId);
  if (!claimed) return;
  const { lease, task } = claimed;
  const attempt = queuedResultAttemptSignal(options.signal);

  try {
    throwIfQueuedResultAborted(attempt.signal);
    if (task.rankCheck.status !== "running") {
      await reconcileTaskWithRankCheck(lease);
      return;
    }
    if (task.error) {
      if (task.readOrdinal === 2 && task.firstReadTaskId) {
        const known = task.costCents === null ? undefined : Number(task.costCents);
        if (await absorbQueuedSecondReadFailure(task, lease, task.error, known)) return;
      }
      const recovery = await queuedHostedRecovery(task);
      const finalCost = recovery ? await recovery.knownCost(task.id) : null;
      if (recovery && finalCost === null) {
        await transitionLease(lease, { state: "provider_failed" });
        return;
      }
      await persistProviderFailure(
        task,
        task.error,
        finalCost ?? (task.costCents === null ? undefined : Number(task.costCents)),
        lease,
      );
      return;
    }
    const result = await persistProviderResult(task, lease, attempt.signal, options);
    if (result === "pending") {
      await transitionLease(lease, { state: "ready" });
      return;
    }
  } catch (error) {
    if (attempt.signal.aborted) {
      await releaseAbortedLease(task, lease).catch(() => undefined);
      throw attempt.signal.reason ?? error;
    }
    // A transient evidence store failure defers this task alone; permanent ones fail it below.
    if (error instanceof QueuedSourceEvidenceError && !error.permanent) {
      await releaseAbortedLease(task, lease).catch(() => undefined);
      return;
    }
    if (error instanceof QueuedResultDeadlineReachedError) {
      await releaseAbortedLease(task, lease);
      return "deadline";
    }
    if (error instanceof RankCheckClosedBeforePersistenceError) {
      await reconcileTaskWithRankCheck(lease);
      return;
    }
    const outcome = queuedFailureOutcome(error, task.id);
    const recovery = await queuedHostedRecovery(task);
    const settledCost = recovery ? await recovery.knownCost(task.id) : null;
    if (recovery && settledCost === null) {
      await releaseAbortedLease(task, lease);
      return;
    }
    const costCents =
      settledCost ??
      chargedProviderCostCents(error) ??
      (task.costCents === null ? undefined : Number(task.costCents));
    const canRepeat =
      providerErrorCodeFromError(error) === "provider_transient" &&
      !isProviderThrottleError(error) &&
      !isProviderAdmissionRefusal(error) &&
      !(error instanceof UnresolvedRedirectError) &&
      !(error instanceof QueuedSourceEvidenceError);
    try {
      if (await absorbQueuedSecondReadFailure(task, lease, outcome.message, costCents)) return;
      if (
        canRepeat &&
        (await holdFailedQueuedFirstRead(
          task,
          lease,
          options.secondRead === true,
          outcome.message,
          costCents,
        ))
      )
        return;
      await persistProviderFailure(
        task,
        outcome.message,
        costCents,
        lease,
        outcome.errorCode,
        "raw" in outcome ? outcome.raw : undefined,
      );
    } catch (failure) {
      if (!(failure instanceof RankCheckClosedBeforePersistenceError)) throw failure;
      await reconcileTaskWithRankCheck(lease);
    }
  } finally {
    attempt.clear();
  }
}

export async function persistReadyQueuedRankCheckTasks(
  batchId: string,
  options: QueuedResultAttemptOptions = {},
) {
  return persistQueuedBatchTasks(batchId, options, persistTask);
}
