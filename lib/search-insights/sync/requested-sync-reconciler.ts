import "server-only";

import { prisma } from "@/lib/db/prisma";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { startSearchInsightsSyncWorkflow } from "@/lib/temporal/search-insights-client";

const DEFAULT_BATCH_SIZE = 25;
const MAX_BATCH_SIZE = 100;

export type RequestedSyncReconciliationResult = {
  claimed: number;
  failed: number;
  scanned: number;
  skipped: number;
  skippedReasons?: { activation_required: number };
  started: number;
};

function boundedBatchSize(value: number | undefined) {
  if (!Number.isInteger(value) || !value) return DEFAULT_BATCH_SIZE;
  return Math.min(MAX_BATCH_SIZE, Math.max(1, value));
}

export async function reconcileRequestedSearchInsightsSyncs(options: { batchSize?: number } = {}) {
  const rows = await prisma.searchAnalyticsImport.findMany({
    orderBy: [{ syncRequestedAt: "asc" }, { id: "asc" }],
    select: { id: true, projectId: true, syncRequestedAt: true },
    take: boundedBatchSize(options.batchSize),
    where: {
      pausedReason: null,
      source: "gsc",
      state: { notIn: ["queued", "running"] },
      syncRequestedAt: { not: null },
      syncStartedAt: null,
    },
  });
  const result: RequestedSyncReconciliationResult = {
    claimed: 0,
    failed: 0,
    scanned: rows.length,
    skipped: 0,
    started: 0,
  };

  for (const row of rows) {
    if (!row.syncRequestedAt) {
      result.skipped += 1;
      continue;
    }
    try {
      await assertRequestAccess(row.projectId, { dataSource: "gsc" });
    } catch (error) {
      if (!isActivationRequiredError(error)) {
        // A failed check is not a refusal: leave the request untouched for the next sweep and
        // keep going, so one row cannot stop the sweep or the worker intents after it.
        result.failed += 1;
        console.error("[search-insights] queued sync access check failed", {
          error,
          importId: row.id,
          projectId: row.projectId,
        });
        continue;
      }
      // Consume this refused request so it cannot occupy the bounded queue indefinitely.
      await prisma.searchAnalyticsImport.updateMany({
        data: { syncRequestedAt: null },
        where: { id: row.id, syncRequestedAt: row.syncRequestedAt, syncStartedAt: null },
      });
      result.skipped += 1;
      result.skippedReasons ??= { activation_required: 0 };
      result.skippedReasons.activation_required += 1;
      continue;
    }
    const syncStartedAt = new Date();
    const claimed = await prisma.searchAnalyticsImport.updateMany({
      data: { syncStartedAt },
      where: {
        id: row.id,
        state: { notIn: ["queued", "running"] },
        syncRequestedAt: row.syncRequestedAt,
        syncStartedAt: null,
      },
    });
    if (claimed.count !== 1) {
      result.skipped += 1;
      continue;
    }
    result.claimed += 1;

    try {
      const started = await startSearchInsightsSyncWorkflow({ projectId: row.projectId });
      await prisma.searchAnalyticsImport.updateMany({
        data: { syncRequestedAt: null },
        where: {
          id: row.id,
          syncRequestedAt: row.syncRequestedAt,
          syncStartedAt,
        },
      });
      result.started += 1;
      console.info("[search-insights] queued sync started", {
        importId: row.id,
        projectId: row.projectId,
        workflowId: started.workflowId,
      });
    } catch (error) {
      result.failed += 1;
      await prisma.searchAnalyticsImport.updateMany({
        data: { syncStartedAt: null },
        where: {
          id: row.id,
          syncRequestedAt: row.syncRequestedAt,
          syncStartedAt,
        },
      });
      console.error("[search-insights] queued sync reconciliation failed", {
        error,
        importId: row.id,
        projectId: row.projectId,
      });
    }
  }

  return result;
}
