import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { WorkerDefinitionSession } from "@/lib/measurement-definitions/worker-session";
import { createProviderRequestAttribution, providerTagForRead } from "@/lib/provider-usage/tag";
import { settledQueuedCustomerPrice } from "@/lib/providers/execution-extension";
import { serpRankLocation } from "@/lib/serp/location";
import { locationForProvider } from "./fallback-location";
import { queuedBatchAttribution } from "./queued-attribution";
import { queuedBillingUnits } from "./queued-pricing";
import { queuedRequestCosts } from "./queued-request-costs";
import { queuedSecondReadRemainder } from "./queued-second-read-consent";
import type { claimQueuedSubmission } from "./queued-submit-claim";
import { queuedRankPaymentLimit } from "./runs/payment-queued";

/** One provider task per queued rank-check task, priced for the usage journal. */
export async function submissionTasks(
  batch: Awaited<ReturnType<typeof claimQueuedSubmission>>["batch"],
  definitions: ReadonlyMap<string, WorkerDefinitionSession>,
) {
  const origin = queuedBatchAttribution(batch);
  if (!batch.connection) throw new Error("Queued provider connection is unavailable");
  const costs = await queuedRequestCosts(
    batch.connection,
    batch.tasks.map((task) => {
      const original = requiredBinding(definitions, task.id);
      return {
        keyword: original.request.keyword,
        depth: original.request.depth,
        restoreAlteredSerpResults: original.restoreAlteredSerpResults,
      };
    }),
    batch.priority === "normal" ? "normal" : "high",
  );
  return Promise.all(
    batch.tasks.map(async (task, index) => {
      const { request, restoreAlteredSerpResults } = requiredBinding(definitions, task.id);
      const attribution = await createProviderRequestAttribution(
        {
          correlationId: task.id,
          feature: "rank_check",
          projectId: batch.projectId,
          source: origin.source,
          trigger: origin.trigger,
        },
        origin.credential,
        batch.connection?.credentialSource === "hosted" ? "hosted" : undefined,
      );
      const tag = task.readOrdinal === 2 ? providerTagForRead(attribution.tag, 2) : attribution.tag;
      return {
        maxCostCents:
          task.readOrdinal === 2
            ? await remainingReadCap(task, costs[index].toFixed(4))
            : await queuedRankPaymentLimit(task.rankCheckId),
        estimate: {
          cents: costs[index].toFixed(4),
          units: String(queuedBillingUnits(request.depth)),
        },
        correlationId: task.id,
        depth: request.depth,
        device: request.device,
        domain: request.domain,
        keyword: request.keyword,
        keywordId: task.keywordId,
        location: locationForProvider(
          "dataforseo",
          serpRankLocation(request.location),
          request.location.kind === "city",
        ),
        stopOnMatch: request.stopOnMatch,
        restoreAlteredSerpResults,
        attribution: { ...attribution, tag },
        tag,
      };
    }),
  );
}

/** This check's own remainder, and only when it pays for the whole repeat. */
async function remainingReadCap(
  task: { firstReadTaskId: string | null; rankCheckId: string },
  quoteCents: string,
) {
  if (!task.firstReadTaskId) return "0";
  const first = await prisma.queuedRankCheckTask.findUnique({
    select: { costCents: true },
    where: { id: task.firstReadTaskId },
  });
  const left = await queuedSecondReadRemainder(
    task.rankCheckId,
    task.firstReadTaskId,
    first?.costCents ?? null,
    quoteCents,
    settledQueuedCustomerPrice,
  );
  return left ? left.toFixed() : "0";
}

function requiredBinding(
  definitions: ReadonlyMap<string, WorkerDefinitionSession>,
  taskId: string,
) {
  const binding = definitions.get(taskId)?.binding;
  if (binding?.request.providerId !== "dataforseo")
    throw new Error("Original queued request is unavailable.");
  return {
    request: binding.request,
    restoreAlteredSerpResults: binding.source.policy.restoreAlteredSerpResults !== false,
  };
}
