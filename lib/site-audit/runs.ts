import "server-only";

import { agentReportSchema } from "@/lib/agent-reports/model";
import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id-resources";
import type { Prisma } from "@/lib/generated/prisma/client";
import { SchedulerDisabledError, schedulerDriver } from "@/lib/scheduler/driver";
import {
  assertSiteAuditOperationAccess,
  lockSiteAuditAdmission,
  rememberSiteAuditBudget,
  resolveSiteAuditBudget,
  settleSiteAuditCrawl,
} from "./budget-extension";
import { interruptSiteAuditRun, type SiteAuditControlActor } from "./interrupt";
import { auditPageEvidence } from "./page-evidence";
import { runProgress } from "./progress";
import { SITE_AUDIT_RECHECK_KIND, type SiteAuditRecheckSpec } from "./recheck-contract";
import { saveSiteAuditSummary } from "./report-store";
import {
  expiredSiteAuditDetailsAt,
  isSiteAuditSummaryExpired,
  siteAuditResumeUntil,
  siteAuditRetentionEnabled,
} from "./retention";
import type { CrawlStopReason } from "./run-contract";
import { type SiteAuditResult, siteAuditResultSchema } from "./schema";
import { auditRunSummary } from "./summary";
import { matchesAuditTarget, urlHash } from "./target";
import { siteAuditWorkerEnabled } from "./worker-config";

export async function createSiteAuditRun(input: {
  projectId: string;
  actorId: string | null;
  domain: string;
  target: string;
  requestedPages: number;
  recheck?: SiteAuditRecheckSpec;
}) {
  return prisma.$transaction(async (tx) => {
    const budget = await resolveSiteAuditBudget(input, tx);
    if (!Number.isSafeInteger(budget.maxPages) || budget.maxPages < 0)
      throw new Error("Invalid site audit page budget.");
    const publicId = makePublicId("agr");
    const now = new Date();
    const exhausted = budget.maxPages === 0;
    const retained = await siteAuditRetentionEnabled(tx, now);
    const body = auditRunSummary({
      target: input.target,
      startedAt: now,
      completedAt: now,
      budgetPages: budget.maxPages,
      requests: 0,
      stopReason: exhausted ? budget.stopReason : "time_limit",
      pages: [],
    });
    const payload = agentReportSchema.parse({
      kind: input.recheck ? SITE_AUDIT_RECHECK_KIND : "site_audit",
      title: `${input.recheck ? "Site audit recheck" : "Site audit"}: ${input.domain}`.slice(
        0,
        160,
      ),
      body,
      provenance: {
        source: "bounded_http_crawl_worker",
        providerCostCents: 0,
        ...(input.recheck ? { recheck: input.recheck } : {}),
      },
    });
    const report = await tx.agentReport.create({
      data: {
        publicId,
        projectId: input.projectId,
        ...payload,
        body: payload.body as Prisma.InputJsonValue,
        provenance: payload.provenance as Prisma.InputJsonValue,
        createdById: input.actorId,
        cacheReuseUntil: new Date(0),
        ...(retained ? { siteAuditRetention: { create: {} } } : {}),
      },
    });
    const run = await tx.siteAuditRun.create({
      data: {
        publicId,
        projectId: input.projectId,
        reportId: report.id,
        target: input.target,
        requestedPages: input.requestedPages,
        budgetPages: budget.maxPages,
        frontierEntries: 1,
        frontierCountedThrough: 0,
        priority: budget.priority,
        frontier: { create: { url: input.target, urlHash: urlHash(input.target), depth: 0 } },
        ...(exhausted ? { state: "stopped", stopReason: budget.stopReason, completedAt: now } : {}),
      },
    });
    await rememberSiteAuditBudget(tx, run.id);
    return {
      id: publicId,
      createdAt: run.createdAt.toISOString(),
      cached: false,
      result: body,
      run: runProgress(run),
    };
  });
}

export { readSiteAuditRun } from "./progress";

export async function readSiteAuditRunReport(
  projectId: string,
  publicId: string,
  stored: SiteAuditResult,
) {
  const run = await prisma.siteAuditRun.findFirst({
    where: { projectId, publicId },
    include: { report: { select: { siteAuditRetention: true } } },
  });
  if (!run) return null;
  const retention = run.report?.siteAuditRetention;
  if (run.state !== "queued" && run.state !== "running") {
    // The run may have finished between loading the report and reading its state.
    const report =
      stored.completedAt === run.completedAt?.toISOString()
        ? null
        : await prisma.agentReport.findUnique({
            where: { id: run.reportId },
            select: { body: true },
          });
    const latest = siteAuditResultSchema.safeParse(report?.body);
    const expired = expiredSiteAuditDetailsAt(retention);
    const result = latest.success ? latest.data : stored;
    return {
      run: runProgress(run, siteAuditResumeUntil(run, retention)),
      result: expired ? { ...result, pages: [], detailsExpiredAt: expired.toISOString() } : result,
    };
  }
  const evidence = await auditPageEvidence(prisma, run.id);
  return {
    run: runProgress(run),
    result: auditRunSummary({
      target: run.target,
      startedAt: run.startedAt ?? run.createdAt,
      completedAt: run.completedAt ?? new Date(),
      budgetPages: run.budgetPages,
      requests: run.requests,
      stopReason: (run.stopReason ?? "time_limit") as CrawlStopReason,
      discoveryLimited: run.discoveryLimited,
      ...evidence,
    }),
  };
}

export { listSiteAuditRunPageSlice, listSiteAuditRunPages } from "./run-pages";

export async function cancelSiteAuditRun(
  projectId: string,
  publicId: string,
  actor: SiteAuditControlActor,
) {
  const run = await prisma.siteAuditRun.findFirst({ where: { projectId, publicId } });
  if (!run) return null;
  const current = await interruptSiteAuditRun(prisma, run.id, "cancelled", undefined, actor);
  if (isSiteAuditSummaryExpired(current.retention)) return null;
  return runProgress(current, siteAuditResumeUntil(current, current.retention));
}

export async function resumeSiteAuditRun(
  projectId: string,
  publicId: string,
  actor: SiteAuditControlActor,
) {
  if (!(await siteAuditWorkerEnabled())) throw new Error("Site audit worker is disabled.");
  if (schedulerDriver() === "none") throw new SchedulerDisabledError();
  await assertSiteAuditOperationAccess(projectId);
  const run = await prisma.siteAuditRun.findFirst({ where: { projectId, publicId } });
  if (!run) return null;
  return prisma.$transaction(async (tx) => {
    await lockSiteAuditAdmission(tx, projectId);
    await tx.$queryRaw`SELECT "id" FROM "site_audit_runs" WHERE "id" = ${run.id} FOR UPDATE`;
    const before = await tx.siteAuditRun.findUniqueOrThrow({
      where: { id: run.id },
      include: {
        project: { select: { domain: true } },
        report: { select: { siteAuditRetention: true } },
      },
    });
    const retention = before.report?.siteAuditRetention;
    if (isSiteAuditSummaryExpired(retention)) return null;
    if (!["paused", "stopped", "failed", "cancelled"].includes(before.state))
      return runProgress(before);
    if (before.stopReason === "discovery_limit") return runProgress(before);
    const resumeUntil = siteAuditResumeUntil(before, retention);
    if (resumeUntil && resumeUntil <= new Date())
      throw new Error("The audit resume window expired. Start a new site audit.");
    if (!matchesAuditTarget(before.project.domain, before.target))
      throw new Error("The project domain changed. Start a new site audit.");
    const budget = await resolveSiteAuditBudget(
      {
        projectId,
        target: before.target,
        requestedPages: before.requestedPages,
        resuming: true,
        runId: run.id,
      },
      tx,
    );
    if (budget.maxPages <= before.pagesCrawled) {
      if (before.state === "stopped" && before.stopReason === budget.stopReason)
        return runProgress(before);
      const stopped = await tx.siteAuditRun.update({
        where: { id: run.id },
        data: {
          state: "stopped",
          budgetPages: budget.maxPages,
          stopReason: budget.stopReason,
          completedAt: new Date(),
        },
      });
      await saveSiteAuditSummary(tx, stopped);
      await settleSiteAuditCrawl(tx, run.id);
      return runProgress(stopped);
    }
    const updated = await tx.siteAuditRun.updateMany({
      where: { id: run.id, state: before.state, generation: before.generation },
      data: {
        state: "queued",
        budgetPages: budget.maxPages,
        priority: budget.priority,
        stopReason: null,
        completedAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        workflowId: null,
        dispatchAfter: null,
        generation: { increment: 1 },
      },
    });
    const current = await tx.siteAuditRun.findUniqueOrThrow({ where: { id: run.id } });
    if (updated.count) {
      const { actorId, ...credential } = actor;
      await writeAudit(
        {
          action: "site_audit.resume",
          actorId,
          projectId,
          targetType: "site_audit_run",
          targetId: publicId,
          before: { state: before.state, generation: before.generation },
          after: { state: current.state, generation: current.generation, ...credential },
        },
        tx,
      );
    }
    return runProgress(current);
  });
}
