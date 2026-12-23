import "server-only";

import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { publishWorkerIntent } from "@/lib/worker-intents/realtime";
import { SUCCESSFUL_TRAFFIC_RUN_STATUSES } from "./first-sync-intent-state";

export const ANALYTICS_SYNC_COOLDOWN_MS = 5 * 60 * 1_000;

export type AnalyticsSyncRequest =
  | { status: "fresh" | "queued" }
  | {
      nextAllowedAt?: string;
      reason: "activation_required" | "cooldown" | "not_connected";
      status: "skipped";
    };

/**
 * Re-arms the worker's traffic intent for the project's analytics connections. Providers report
 * whole days with a lag, so a connection that already synced today has nothing newer to read.
 * Search Console has its own importer and is not requested here.
 */
export async function requestAnalyticsSync(input: {
  actorId: string | null;
  now: Date;
  projectId: string;
}): Promise<AnalyticsSyncRequest> {
  const { actorId, now, projectId } = input;
  try {
    await assertRequestAccess(projectId);
  } catch (error) {
    if (!isActivationRequiredError(error)) throw error;
    return { reason: "activation_required", status: "skipped" };
  }
  const connections = await prisma.providerConnection.findMany({
    select: {
      firstSyncFinishedAt: true,
      firstSyncRequestedAt: true,
      id: true,
      project: { select: { publicId: true } },
      provider: true,
    },
    where: {
      enabled: true,
      kind: "analytics",
      projectId,
      provider: { not: "gsc" },
      status: "connected",
    },
  });
  if (connections.length === 0) return { reason: "not_connected", status: "skipped" };

  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const synced = new Set(
    (
      await prisma.operationalRun.findMany({
        distinct: ["connectionId"],
        select: { connectionId: true },
        where: {
          connectionId: { in: connections.map(({ id }) => id) },
          kind: "traffic_sync",
          projectId,
          startedAt: { gte: dayStart },
          status: { in: [...SUCCESSFUL_TRAFFIC_RUN_STATUSES] },
        },
      })
    ).map(({ connectionId }) => connectionId),
  );
  const due = connections.filter(({ id }) => !synced.has(id));
  if (due.length === 0) return { status: "fresh" };

  const requested: string[] = [];
  let pending = false;
  let cooldownUntil: number | null = null;
  for (const connection of due) {
    const { firstSyncFinishedAt, firstSyncRequestedAt, id, provider } = connection;
    if (firstSyncRequestedAt && !firstSyncFinishedAt) {
      pending = true;
      continue;
    }
    const allowedAt = (firstSyncRequestedAt?.getTime() ?? 0) + ANALYTICS_SYNC_COOLDOWN_MS;
    if (allowedAt > now.getTime()) {
      cooldownUntil = Math.min(cooldownUntil ?? allowedAt, allowedAt);
      continue;
    }
    // The compare on the old request makes parallel calls agree on one intent.
    const { count } = await prisma.providerConnection.updateMany({
      data: { firstSyncFinishedAt: null, firstSyncRequestedAt: now, firstSyncStartedAt: null },
      where: { enabled: true, firstSyncRequestedAt, id, projectId, status: "connected" },
    });
    pending = true;
    if (count === 1) requested.push(provider);
  }
  if (requested.length > 0) {
    void publishWorkerIntent("traffic_first_sync").catch(() => undefined);
    // The intent is already durable, so a failed audit must not invite a retry.
    await writeAudit({
      action: "traffic.sync_now",
      actorId,
      after: { providers: requested },
      projectId,
      targetId: connections[0]?.project.publicId ?? null,
      targetType: "project",
    }).catch((error: unknown) => {
      console.error("[traffic] sync request audit could not be written", { error, projectId });
    });
  }
  if (pending) return { status: "queued" };
  return {
    reason: "cooldown",
    status: "skipped",
    ...(cooldownUntil === null ? {} : { nextAllowedAt: new Date(cooldownUntil).toISOString() }),
  };
}
