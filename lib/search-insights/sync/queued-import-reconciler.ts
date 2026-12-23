import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { isProjectSyncPaused } from "@/lib/schedules/sync-pauses";
import {
  startSearchInsightsBackfillWorkflow,
  startSearchInsightsSyncWorkflow,
} from "@/lib/temporal/search-insights-client";
import {
  ACTIVATION_HOLD,
  holdQueuedImportForActivation,
  NOT_HELD_FOR_ACTIVATION,
} from "./activation-hold";
import { resolveSearchInsightsConnection } from "./credentials";
import { resolveOrganicSessionsConnection } from "./sessions-credentials";

const DEFAULT_BATCH_SIZE = 25;
const MAX_BATCH_SIZE = 100;
// A sweep starts at most batchSize workflows and scans at most four pages.
const MAX_SCAN_BATCHES = 4;

type QueuedImportSource = "ga4" | "gsc";

export type QueuedImportReconciliationResult = {
  attempted: number;
  failed: number;
  scanned: number;
  skipped: number;
  skippedReasons?: { activation_required: number };
  stamped: number;
  /** Held rows whose account may run requests again; the main scan starts them. */
  released?: number;
};

function boundedBatchSize(value: number | undefined) {
  if (!Number.isInteger(value) || !value) return DEFAULT_BATCH_SIZE;
  return Math.min(MAX_BATCH_SIZE, Math.max(1, value));
}

/**
 * Whether the backfill still has history to walk. False once the cursor has passed the earliest
 * target, which is what a completed import looks like.
 */
function unfinished(row: { cursorDate: Date | null; earliestTargetDate: Date | null }) {
  return !(row.cursorDate && row.earliestTargetDate && row.cursorDate < row.earliestTargetDate);
}

async function matchesActiveConnection(row: {
  projectId: string;
  property: string;
  source: QueuedImportSource;
}) {
  if (row.source === "gsc" && (await isProjectSyncPaused(row.projectId, "search_console_import")))
    return false;
  const connection =
    row.source === "gsc"
      ? await resolveSearchInsightsConnection(row.projectId)
      : await resolveOrganicSessionsConnection(row.projectId);
  return connection?.property === row.property;
}

/**
 * Rechecks a bounded page of held rows, least recently checked first. A row whose account may
 * run requests again drops its hold; a row still refused is touched so the next sweep checks
 * other rows first. The page never shares the main scan budget.
 */
async function releaseActivationHolds(limit: number, result: QueuedImportReconciliationResult) {
  const held = await prisma.searchAnalyticsImport.findMany({
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true, projectId: true, source: true },
    take: limit,
    where: { lastErrorClass: ACTIVATION_HOLD, pausedReason: null, state: "queued" },
  });
  for (const row of held) {
    try {
      await assertRequestAccess(row.projectId, { dataSource: row.source });
    } catch (error) {
      if (!isActivationRequiredError(error)) {
        result.failed += 1;
        console.error("[search-insights] activation hold recheck failed", {
          error,
          importId: row.id,
          projectId: row.projectId,
        });
        continue;
      }
      await holdQueuedImportForActivation(row.id);
      continue;
    }
    const released = await prisma.searchAnalyticsImport.updateMany({
      data: { lastErrorClass: null },
      where: { id: row.id, lastErrorClass: ACTIVATION_HOLD },
    });
    if (released.count === 1) result.released = (result.released ?? 0) + 1;
  }
}

export async function reconcileQueuedSearchInsightsImports(options: { batchSize?: number } = {}) {
  const batchSize = boundedBatchSize(options.batchSize);
  const scanLimit = batchSize * MAX_SCAN_BATCHES;
  const result: QueuedImportReconciliationResult = {
    attempted: 0,
    failed: 0,
    scanned: 0,
    skipped: 0,
    stamped: 0,
  };
  let cursorId: string | undefined;

  await releaseActivationHolds(batchSize, result);

  while (result.scanned < scanLimit && result.attempted < batchSize) {
    const rows = await prisma.searchAnalyticsImport.findMany({
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        cursorDate: true,
        earliestTargetDate: true,
        id: true,
        projectId: true,
        property: true,
        source: true,
      },
      take: Math.min(batchSize, scanLimit - result.scanned),
      where: {
        ...NOT_HELD_FOR_ACTIVATION,
        pausedReason: null,
        source: { in: ["gsc", "ga4"] },
        state: "queued",
      },
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      if (result.attempted >= batchSize) break;
      result.scanned += 1;
      cursorId = row.id;
      const source = row.source as QueuedImportSource;
      try {
        if (!(await matchesActiveConnection({ ...row, source }))) {
          result.skipped += 1;
          continue;
        }
        await assertRequestAccess(row.projectId, { dataSource: row.source });
        result.attempted += 1;
        // A queued row with history left is a backfill. A queued row with none is a sync the user
        // asked for on an import that already finished, which is what the Sync now button now
        // records instead of starting a workflow it cannot reach. Skipping the second case, as
        // this loop used to, would turn that button into a control that quietly does nothing.
        const started = unfinished(row)
          ? await startSearchInsightsBackfillWorkflow({
              projectId: row.projectId,
              property: row.property,
              source,
            })
          : await startSearchInsightsSyncWorkflow({ projectId: row.projectId });
        if (!(await matchesActiveConnection({ ...row, source }))) {
          result.skipped += 1;
          continue;
        }
        console.info("[search-insights] queued backfill started", {
          importId: row.id,
          projectId: row.projectId,
          source,
          workflowId: started.workflowId,
        });
        const propertyGuard = (
          source === "gsc"
            ? { propertyKey: row.property, status: "active" }
            : { ga4PropertyId: row.property, status: "active" }
        ) satisfies Prisma.SearchInsightsPropertyRegistryWhereInput;
        const stamped = await prisma.searchAnalyticsImport.updateMany({
          data: { workflowId: started.workflowId },
          where: {
            id: row.id,
            pausedReason: null,
            project: { searchInsightsPropertyRegistry: { some: propertyGuard } },
            state: "queued",
          },
        });
        if (stamped.count === 1) result.stamped += 1;
        else result.skipped += 1;
      } catch (error) {
        if (isActivationRequiredError(error)) {
          // Held rows leave this scan, so a refused account never spends the budget twice.
          await holdQueuedImportForActivation(row.id);
          result.skipped += 1;
          result.skippedReasons ??= { activation_required: 0 };
          result.skippedReasons.activation_required += 1;
          continue;
        }
        result.failed += 1;
        console.error("[search-insights] queued import reconciliation failed", {
          error,
          importId: row.id,
          projectId: row.projectId,
          source,
        });
      }
    }
    if (rows.length < batchSize) break;
  }
  return result;
}
