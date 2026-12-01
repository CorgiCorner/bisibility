import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import {
  accountHealthAdapter,
  accountHealthProviders,
} from "@/lib/providers/account-health/registry";
import { initializeAccountSchedules, retireAccountSchedules } from "./auto-schedule";
import { AUTO_CHECK_INCIDENT_REASONS, nextAccountCheck } from "./cadence";
import { checkRecoveryAccount } from "./check-account";

export async function checkDueProviderAccounts() {
  const now = new Date();
  const providers = accountHealthProviders().filter((id) => {
    const probe = accountHealthAdapter(id)?.probe;
    return probe?.available && probe.cost === "non_billable" && probe.automaticRecheck.length > 0;
  });
  await retireAccountSchedules(providers, now);
  await initializeAccountSchedules(providers, now);
  let scanned = 0;
  let checked = 0;
  let skipped = 0;
  let failed = 0;
  let activationRequired = 0;
  let cursor: { nextCheckAt: Date | null; connectionId: string } | undefined;
  const batchSize = 5;
  // A refused Free row is deferred, not consumed: it neither fills the batch nor returns on the
  // next run, and it stays eligible for a later recheck after activation.
  while (scanned - activationRequired < batchSize) {
    const take = batchSize - (scanned - activationRequired);
    const rows = await prisma.providerConnectionRecovery.findMany({
      where: {
        nextCheckAt: { lte: now },
        ...(cursor?.nextCheckAt
          ? {
              OR: [
                { nextCheckAt: { gt: cursor.nextCheckAt } },
                { nextCheckAt: cursor.nextCheckAt, connectionId: { gt: cursor.connectionId } },
              ],
            }
          : {}),
        connection: {
          enabled: true,
          credentialSource: "own",
          status: { in: ["connected", "needs_reauth"] },
          provider: { in: providers },
        },
        currentIncident: {
          is: {
            resolvedAt: null,
            reason: {
              in: [...AUTO_CHECK_INCIDENT_REASONS],
            },
          },
        },
      },
      select: {
        nextCheckAt: true,
        connectionId: true,
        currentIncident: { select: { startedAt: true } },
        connection: {
          select: { publicId: true, projectId: true, project: { select: { publicId: true } } },
        },
      },
      orderBy: [{ nextCheckAt: "asc" }, { connectionId: "asc" }],
      take,
    });
    if (!rows.length) break;
    cursor = rows.at(-1);
    for (const row of rows) {
      scanned++;
      try {
        const result = await checkRecoveryAccount({
          projectId: row.connection.projectId,
          projectPublicId: row.connection.project.publicId,
          connectionPublicId: row.connection.publicId,
          actorId: null,
          automatic: true,
        });
        if (["checking", "cooldown", "skipped", "stale"].includes(result.accountState)) skipped++;
        else checked++;
      } catch (error) {
        if (isOperationAccessDeniedError(error) && error.reason === "activation_required") {
          skipped++;
          activationRequired++;
          const startedAt = row.currentIncident?.startedAt;
          await prisma.providerConnectionRecovery.updateMany({
            where: { connectionId: row.connectionId, nextCheckAt: row.nextCheckAt },
            data: {
              nextCheckAt: startedAt ? nextAccountCheck({ startedAt, now, attempt: 3 }) : null,
            },
          });
        } else failed++;
      }
    }
    if (rows.length < take) break;
  }
  return {
    status: "completed" as const,
    scanned,
    checked,
    skipped,
    failed,
    ...(activationRequired ? { skipReasons: { activation_required: activationRequired } } : {}),
  };
}
