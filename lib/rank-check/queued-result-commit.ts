import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { keywordMembershipSchedule } from "@/lib/keywords/schedule-membership";
import { loadDefinitionComparablePrevious } from "@/lib/measurement-definitions/worker-comparable";
import { queuedDataForSeoObservation } from "@/lib/observation/queued-dataforseo";
import { settledQueuedCustomerPrice } from "@/lib/providers/execution-extension";
import { DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS } from "@/lib/providers/serp/dataforseo-payload";
import { dataForSeoQueuedTaskTag } from "@/lib/providers/serp/dataforseo-queued";
import { queuedBatchAttribution } from "@/lib/rank-check/queued-attribution";
import {
  assertQueuedPersistenceLease,
  type QueuedPersistenceLease,
} from "@/lib/rank-check/queued-persistence-lease";
import { dataForSeoQueuedEstimate } from "@/lib/rank-check/queued-pricing";
import type { QueuedResultAttemptOptions } from "@/lib/rank-check/queued-result-attempt";
import { queuedResultTransactionOptions } from "@/lib/rank-check/queued-result-attempt";
import { terminalizeLease } from "@/lib/rank-check/queued-result-finalization";
import type { QueuedTask } from "@/lib/rank-check/queued-results-load";
import { persistRankCheck } from "@/lib/rank-check/runner";
import { computeNextCheckAt } from "@/lib/rank-check/schedule";
import { resolveSerpDepth } from "@/lib/serp/constants";
import { CURRENT_RANK_NORMALIZATION_VERSION } from "./normalization-version";
import { organicDomainRanksFromV2Results } from "./organic-ranks";
import { completeQueuedSecondRead, saveHeldRead } from "./queued-held-read";
import type { HeldQueuedRead } from "./queued-second-read";
import { queuedSecondReadReason } from "./queued-second-read";
import { queuedSecondReadRemainder } from "./queued-second-read-consent";
import { rankCheckMaxReads } from "./second-read";

type CommitInput = {
  connectionId?: string;
  costCents: number | null;
  reportedCost: number | null;
  decision: { outcome: string; position: number | null; rankingUrl: string | null };
  raw: Prisma.InputJsonObject;
  providerTask: { status_code?: number };
  items: readonly unknown[];
  definition: {
    id: string;
    request: { targetUrl?: string | null; depth: number; domain?: string };
  };
};

/** The repeat is funded by this check's own remainder alone, priced in the consent's units. */
async function repeatFits(task: QueuedTask, costCents: number | null) {
  const quote = dataForSeoQueuedEstimate(
    task.batch.priority === "normal" ? "normal" : "high",
    resolveSerpDepth(task.rankCheck.requestedDepth ?? undefined),
    task.keyword.text,
    task.keyword.project.restoreAlteredSerpResults,
  );
  const left = await queuedSecondReadRemainder(
    task.rankCheckId,
    task.id,
    costCents,
    quote,
    settledQueuedCustomerPrice,
  );
  return left !== null;
}

function maxReads(task: QueuedTask) {
  return rankCheckMaxReads({
    provider: "dataforseo",
    hosted: task.batch.connection?.credentialSource === "hosted",
    restoreAlteredSerpResults: task.keyword.project.restoreAlteredSerpResults,
  });
}

function ranksFrom(raw: Prisma.InputJsonObject) {
  const results = raw.organic_results;
  return Array.isArray(results) ? organicDomainRanksFromV2Results(results as never) : null;
}

/** Persists one queued result, or holds it when a second read is still allowed. */
export async function commitQueuedProviderResult(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  options: QueuedResultAttemptOptions,
  input: CommitInput,
) {
  const checkedAt = new Date();
  const requestedDepth = resolveSerpDepth(input.definition.request.depth);
  const observation = queuedDataForSeoObservation(
    input.providerTask,
    input.items,
    requestedDepth,
    checkedAt,
    input.decision.outcome === "match",
    input.definition.request as never,
  );
  const previous = await loadDefinitionComparablePrevious(
    input.definition as never,
    observation,
    input.decision.position,
    checkedAt,
  );
  const noResult =
    input.items.length === 0 ||
    input.providerTask.status_code === DATA_FOR_SEO_NO_SEARCH_RESULTS_STATUS;
  const held: HeldQueuedRead = {
    checkedAt: checkedAt.toISOString(),
    comparisonAllowed: previous !== null,
    costCents: input.costCents,
    kind: "result",
    observation,
    organicRanks: ranksFrom(input.raw),
    position: input.decision.position,
    predecessorRankCheckId: previous?.id ?? null,
    previousPosition: previous?.position ?? null,
    previousRankingUrl: previous?.rankingUrl ?? null,
    previousRaw: previous?.raw ?? null,
    providerCostCents: input.reportedCost,
    rankingUrl: input.decision.rankingUrl,
    raw: input.raw,
    reason: "missing_after_ranked",
    requestedDepth,
  };
  if (task.readOrdinal === 2) {
    await completeQueuedSecondRead(task, lease, held);
    return "completed" as const;
  }
  const reason = queuedSecondReadReason({
    costKnown: input.costCents !== null,
    enabled: options.secondRead === true,
    maxReads: maxReads(task),
    noResult,
    position: input.decision.position,
    previousPosition: previous?.position ?? null,
    readOrdinal: task.readOrdinal,
  });
  if (reason && (await repeatFits(task, input.costCents))) {
    await saveHeldRead(task, lease, { ...held, reason });
    return "awaiting_second_read" as const;
  }
  const schedule = keywordMembershipSchedule(
    task.keyword.checkSchedule,
    task.keyword.id,
    task.keyword.project.defaults?.timezone ?? "UTC",
    checkedAt,
  );
  const origin = queuedBatchAttribution(task.batch);
  await persistRankCheck(
    {
      attempts: [],
      connectionId: input.connectionId,
      existingRankCheckId: task.rankCheckId,
      expectedUrlAtCheck: input.definition.request.targetUrl ?? null,
      hasDefaults: Boolean(task.keyword.project.defaults),
      hasSchedule: Boolean(task.keyword.schedule),
      keywordId: task.keyword.id,
      keywordPublicId: task.keyword.publicId,
      keywordTargetUrl: input.definition.request.targetUrl ?? null,
      predecessorRankCheckId: previous?.id ?? null,
      persistenceFinalize: terminalizeLease(lease, "completed"),
      persistenceGuard: (tx) => assertQueuedPersistenceLease(tx, lease),
      previousRankingUrl: previous?.rankingUrl ?? null,
      previousRaw: previous?.raw ?? undefined,
      projectId: task.keyword.projectId,
      providerRequestId: task.providerTaskId ?? undefined,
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
      comparisonAllowed: previous !== null,
      definitionBindingId: input.definition.id,
      providerCostCents:
        input.reportedCost !== null && input.reportedCost > 0 ? input.reportedCost : undefined,
      rankCheck: {
        billingUnits: 1,
        checkedAt,
        costCents: input.costCents,
        estimatedCostCents:
          input.costCents !== null || task.rankCheck.estimatedCostCents == null
            ? null
            : Number(task.rankCheck.estimatedCostCents),
        keywordId: task.keyword.id,
        normalizationVersion: CURRENT_RANK_NORMALIZATION_VERSION,
        observation,
        organicRanks: ranksFrom(input.raw),
        position: input.decision.position,
        previousPosition: previous?.position ?? null,
        provider: "dataforseo",
        rankingUrl: input.decision.rankingUrl,
        raw: input.raw,
        requestedDepth,
      },
      recoveryContextHash: task.recoveryContextHash ?? undefined,
      scheduleUpdate: {
        lastCheckedAt: checkedAt,
        nextCheckAt: computeNextCheckAt(schedule, checkedAt, task.keyword.id),
      },
    },
  );
  return "completed" as const;
}

export async function holdFailedQueuedFirstRead(
  task: QueuedTask,
  lease: QueuedPersistenceLease,
  enabled: boolean,
  message: string,
  costCents: number | undefined,
) {
  if (costCents === undefined) return false;
  const reason = queuedSecondReadReason({
    costKnown: true,
    enabled,
    maxReads: maxReads(task),
    noResult: true,
    position: null,
    previousPosition: task.rankCheck.previousPosition,
    readOrdinal: task.readOrdinal,
  });
  if (!reason || !(await repeatFits(task, costCents))) return false;
  await saveHeldRead(task, lease, {
    checkedAt: new Date().toISOString(),
    comparisonAllowed: false,
    costCents,
    kind: "failure",
    message,
    observation: null,
    organicRanks: null,
    position: null,
    predecessorRankCheckId: null,
    previousPosition: task.rankCheck.previousPosition,
    providerCostCents: costCents,
    rankingUrl: null,
    raw: null,
    reason,
    requestedDepth: resolveSerpDepth(task.rankCheck.requestedDepth ?? undefined),
  });
  return true;
}
