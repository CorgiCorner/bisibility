import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Marks an import whose account must activate a paid plan before it may run requests. The row
 * keeps its state, cursor and plan, so the queued reconciler restarts it once the account may
 * run requests again. The reason is not a pause: nothing the person did stopped it.
 */
export const ACTIVATION_HOLD = "activation_required";

/** Prisma `not` drops NULL rows, so the filter names both cases explicitly. */
export const NOT_HELD_FOR_ACTIVATION = {
  OR: [{ lastErrorClass: null }, { lastErrorClass: { not: ACTIVATION_HOLD } }],
} satisfies Prisma.SearchAnalyticsImportWhereInput;

/** Holds a queued row; the write also moves it to the back of the hold recheck order. */
export async function holdQueuedImportForActivation(importId: string) {
  await prisma.searchAnalyticsImport.updateMany({
    data: { lastErrorClass: ACTIVATION_HOLD, updatedAt: new Date() },
    where: { id: importId, pausedReason: null, state: "queued" },
  });
}

/**
 * A refused batch closes its workflow. The row gives up the closed execution's id and returns to
 * the queue under the hold, so it no longer reads as a running backfill, a manual sync is not
 * answered with "already running", and the reconciler restarts it from its cursor once the
 * account may run requests again. User pauses, failures and lost authorization keep their state.
 */
export async function holdRefusedBackfillForActivation(importId: string) {
  await prisma.searchAnalyticsImport.updateMany({
    data: {
      lastErrorClass: ACTIVATION_HOLD,
      pausedReason: null,
      state: "queued",
      workflowId: null,
    },
    where: {
      id: importId,
      OR: [
        { state: { in: ["queued", "running", "waiting_for_first_data"] } },
        { pausedReason: "rate_limited", state: "paused" },
      ],
    },
  });
}
