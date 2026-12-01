import "server-only";
import { writeAudit } from "@/lib/auth/audit";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { settleSiteAuditCrawl } from "./budget-extension";
import { saveSiteAuditSummary } from "./report-store";
import { isSiteAuditSummaryExpired, siteAuditResumeUntil } from "./retention";

export type SiteAuditControlActor = {
  actorId: string | null;
  credentialId?: string;
  credentialKind?: string;
};

export async function interruptSiteAuditRun(
  db: PrismaClient,
  id: string,
  state: "cancelled" | "failed" | "paused",
  generation?: number,
  actor?: SiteAuditControlActor,
  expiredWorkflowId?: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM site_audit_runs WHERE id = ${id} FOR UPDATE`;
    const before = await tx.siteAuditRun.findUniqueOrThrow({
      where: { id },
      include: { report: { select: { siteAuditRetention: true } } },
    });
    const retention = before.report?.siteAuditRetention;
    const resumeUntil = siteAuditResumeUntil(before, retention);
    const allowed =
      state === "cancelled" ? ["queued", "running", "paused", "stopped"] : ["queued", "running"];
    if (
      !allowed.includes(before.state) ||
      before.stopReason === "discovery_limit" ||
      isSiteAuditSummaryExpired(retention) ||
      (resumeUntil && resumeUntil <= new Date()) ||
      (generation !== undefined && generation !== before.generation)
    )
      return { ...before, retention };
    const updated = await tx.siteAuditRun.updateMany({
      where: {
        id,
        generation: before.generation,
        state: before.state,
        ...(expiredWorkflowId
          ? {
              workflowId: expiredWorkflowId,
              OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: new Date() } }],
            }
          : {}),
      },
      data: {
        state,
        stopReason: state === "cancelled" ? "cancelled" : state === "failed" ? "error" : null,
        completedAt: state === "paused" ? null : new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
    const run = await tx.siteAuditRun.findUniqueOrThrow({ where: { id } });
    if (updated.count) {
      await saveSiteAuditSummary(tx, run);
      await settleSiteAuditCrawl(tx, id);
      if (actor && state === "cancelled") {
        const { actorId, ...credential } = actor;
        await writeAudit(
          {
            action: "site_audit.cancel",
            actorId,
            projectId: run.projectId,
            targetType: "site_audit_run",
            targetId: run.publicId,
            before: { state: before.state, generation: before.generation },
            after: { state: run.state, generation: run.generation, ...credential },
          },
          tx,
        );
      }
    }
    return { ...run, retention };
  });
}
