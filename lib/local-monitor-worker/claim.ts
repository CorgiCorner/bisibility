import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { requireLocalTime } from "@/lib/local-monitoring-store/canonical";
import type { LocalDatabase, LocalTransaction } from "@/lib/local-monitoring-store/context";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccessInTransaction } from "@/lib/operations/access-extension";
import type { MonitorWorkerClaim } from "./contracts";
import { loadMonitorJob, MONITOR_WORKER_LEASE_MS } from "./repository";
/** Opaque workflow IDs are looked up in the immutable accepted-command store, never treated as authority. */
export async function claimMonitorJob(
  id: string,
  db: LocalDatabase = prisma,
  clock = () => new Date(),
): Promise<MonitorWorkerClaim | null> {
  return db.$transaction(async (tx) => {
    const dispatchable = await lockDispatchableMonitorJob(tx, id, clock);
    if (!dispatchable) return null;
    const { job, now } = dispatchable;
    const token = randomUUID(),
      generation = job.leaseVersion + 1;
    // A deferred activation refusal ends when the intent is claimed; a retained run keeps its reason.
    await tx.$executeRaw`UPDATE local_monitor_launch_intents SET state='running',reason=CASE WHEN "runId" IS NULL AND reason='activation_required' THEN NULL ELSE reason END,"leaseToken"=${token},"leaseVersion"=${generation},"leaseExpiresAt"=${new Date(now.getTime() + MONITOR_WORKER_LEASE_MS)},version=version+1,"updatedAt"=${now} WHERE id=${job.id}`;
    return { id: job.id, token, generation };
  });
}

/**
 * Blocks only new submissions. A retained run still owns its original collection and cleanup.
 * `defer` leaves a refused intent queued under a lease, so it restarts once the account is paid
 * and stays out of the dispatch window meanwhile; an expired consent is blocked either way.
 */
export async function lockDispatchableMonitorJob(
  tx: LocalTransaction,
  id: string,
  clock = () => new Date(),
  refusal: "block" | "defer" = "block",
) {
  const found = await loadMonitorJob(tx, id);
  if (!found) return null;
  await tx.$queryRaw`SELECT id FROM projects WHERE id=${found.projectId} FOR UPDATE`;
  const job = await loadMonitorJob(tx, id, true);
  const now = requireLocalTime(clock());
  if (
    !job ||
    job.state === "complete" ||
    job.state === "blocked" ||
    (job.leaseExpiresAt && job.leaseExpiresAt > now)
  )
    return null;
  if (job.runId) return { job, now };
  try {
    await assertRequestAccessInTransaction(tx, job.projectId);
    return { job, now };
  } catch (error) {
    if (!isActivationRequiredError(error)) throw error;
    if (refusal === "defer" && job.expiresAt > now) {
      await tx.$executeRaw`UPDATE local_monitor_launch_intents SET reason=${error.reason},"leaseToken"=${randomUUID()},"leaseExpiresAt"=${new Date(now.getTime() + MONITOR_WORKER_LEASE_MS)},version=version+1,"updatedAt"=${now} WHERE id=${job.id}`;
      return null;
    }
    await tx.$executeRaw`UPDATE local_monitor_launch_intents SET state='blocked',reason=${error.reason},"leaseToken"=NULL,"leaseExpiresAt"=NULL,version=version+1,"updatedAt"=${now} WHERE id=${job.id}`;
    return null;
  }
}
