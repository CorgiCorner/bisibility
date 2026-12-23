import "server-only";
import { failAppRun } from "@/lib/assistant/app-run-close";
import type { AppRunClaim } from "@/lib/assistant/app-run-worker";
import { expireAssistantApprovals } from "@/lib/assistant/approval-expiry";
import { assistantTransaction } from "@/lib/assistant/transaction";
import { prisma } from "@/lib/db/prisma";

const BATCH = 50;
/** A question no worker took within this time fails; an answer this late helps nobody. */
const QUEUE_LIMIT_MS = 10 * 60_000;

type Due = AppRunClaim & {
  leaseUntil: Date | null;
  requestedAt: Date;
  state: "queued" | "running" | "waiting";
};

export async function hasPendingAppRun() {
  const [row] = await prisma.$queryRaw<{ pending: boolean }[]>`SELECT EXISTS (
    SELECT 1 FROM assistant_app_runs
    WHERE (state IN ('queued', 'waiting') AND "probeAt" <= (clock_timestamp() AT TIME ZONE 'UTC'))
      OR (state = 'running' AND "leaseUntil" <= (clock_timestamp() AT TIME ZONE 'UTC'))
  ) AS pending`;
  return row?.pending ?? false;
}

/** Moves the next look forward first, so a failed start is retried without blocking the others. */
async function dueAppRuns() {
  return prisma.$queryRaw<Due[]>`WITH due AS (
      SELECT "runId" FROM assistant_app_runs
      WHERE (state IN ('queued', 'waiting') AND "probeAt" <= (clock_timestamp() AT TIME ZONE 'UTC'))
        OR (state = 'running' AND "leaseUntil" <= (clock_timestamp() AT TIME ZONE 'UTC'))
      ORDER BY "probeAt", "runId" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED
    ) UPDATE assistant_app_runs r
      SET "probeAt" = (clock_timestamp() AT TIME ZONE 'UTC')
        + CASE WHEN r.state = 'queued' THEN INTERVAL '10 seconds' ELSE INTERVAL '60 seconds' END
      FROM due WHERE r."runId" = due."runId"
      RETURNING r."runId", r.phase, r.state, r."leaseUntil", r."requestedAt"`;
}

export async function dispatchAppRuns(
  start: (claim: AppRunClaim) => Promise<void>,
  now = new Date(),
) {
  let started = 0;
  for (const { phase, requestedAt, runId, state } of await dueAppRuns()) {
    try {
      if (state === "waiting") {
        await assistantTransaction((tx) => expireAssistantApprovals(tx, runId, now));
      } else if (state === "running") {
        await assistantTransaction((tx) => failAppRun(tx, { phase, runId, state }, "internal"));
      } else if (now.getTime() - requestedAt.getTime() > QUEUE_LIMIT_MS) {
        await assistantTransaction((tx) => failAppRun(tx, { phase, runId, state }, "timeout"));
      } else {
        await start({ phase, runId });
        started++;
      }
    } catch {
      console.error("[assistant] app run dispatch failed");
    }
  }
  return { started };
}
