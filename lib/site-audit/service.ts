import "server-only";
import { createAgentReport, getAgentReport, listAgentReports } from "@/lib/agent-reports/service";
import { consume } from "@/lib/api/ratelimit";
import { type Actor, authorize } from "@/lib/auth/authorize";
import { prisma } from "@/lib/db/prisma";
import { assertProjectWritable } from "@/lib/deployment/project-write-mode";
import { requireTrackedDomain } from "@/lib/projects/tracked-domain";
import { SchedulerDisabledError, schedulerDriver } from "@/lib/scheduler/driver";
import { assertSiteAuditOperationAccess, hostedSiteAuditBudgetEnabled } from "./budget-extension";
import { crawlSite } from "./crawl";
import { AuditRateLimitError } from "./errors";
import { auditIssueOverviewFromPages } from "./issue-overview";
import { siteAuditNetworkTransport } from "./origin-window";
import { siteAuditRetentionDates, siteAuditRetentionEnabled } from "./retention";
import { createSiteAuditRun, readSiteAuditRunReport } from "./runs";
import {
  type SavedSiteAudit,
  siteAuditResultSchema,
  siteAuditSchema,
  siteAuditWorkerSchema,
} from "./schema";
import { auditTarget } from "./target";
import { siteAuditInlineFallbackEnabled, siteAuditWorkerEnabled } from "./worker-config";

export const SITE_AUDIT_KIND = "site_audit";
type AuditProject = { id: string; domain: string | null; writeMode?: unknown };
export async function runSiteAudit(
  context: {
    actor: Actor;
    actorId?: string | null;
    project: AuditProject;
    newAudit?: boolean;
  },
  input: unknown,
): Promise<SavedSiteAudit> {
  const { maxPages } = siteAuditWorkerSchema.parse(input);
  const { project } = context;
  authorize(context.actor, "create", { projectId: project.id, type: "project" });
  assertProjectWritable(project);
  let workerEnabled = await siteAuditWorkerEnabled();
  if (workerEnabled && schedulerDriver() === "none") {
    if (!(await siteAuditInlineFallbackEnabled())) throw new SchedulerDisabledError();
    workerEnabled = false;
  }
  if (!workerEnabled) siteAuditSchema.parse(input);
  const domain = requireTrackedDomain(project);
  const target = auditTarget(domain);
  const policy = await prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    select: { lookupCacheTtlSeconds: true },
  });
  const ttl = policy.lookupCacheTtlSeconds ?? 300;
  if (!context.newAudit) {
    const cached = await readReusableAudit(project.id, target.href, maxPages, ttl);
    if (cached) return cached;
  }
  if (!workerEnabled && (await hostedSiteAuditBudgetEnabled())) throw new SchedulerDisabledError();
  await authorizeSiteAuditRun(project.id);
  if (workerEnabled)
    return createSiteAuditRun({
      projectId: project.id,
      actorId: context.actorId ?? context.actor.id,
      domain,
      target: target.href,
      requestedPages: maxPages,
    });
  const retained =
    schedulerDriver() !== "none" && (await siteAuditRetentionEnabled(prisma, new Date()));
  const result = await crawlSite(domain, maxPages, siteAuditNetworkTransport(prisma, project.id));
  const report = await createAgentReport({
    projectId: project.id,
    actorId: context.actorId ?? context.actor.id,
    kind: SITE_AUDIT_KIND,
    cacheReuseUntil: new Date(Date.now() + ttl * 1000),
    title: `Site audit: ${domain}`,
    body: retained
      ? { ...result, issueOverview: auditIssueOverviewFromPages(result.pages) }
      : result,
    provenance: { source: "bounded_http_crawl", limits: result.limits, providerCostCents: 0 },
    ...(retained
      ? { siteAuditRetention: siteAuditRetentionDates(new Date(result.completedAt), false) }
      : {}),
  });
  return { id: report.id, createdAt: report.createdAt, cached: false, result };
}

export async function authorizeSiteAuditRun(projectId: string) {
  await assertSiteAuditOperationAccess(projectId);
  const allowed = await consume({
    prefix: "bisibility:site-audit",
    bucketKey: projectId,
    limit: 2,
    windowSeconds: 60,
  });
  if (!allowed.success)
    throw new AuditRateLimitError(allowed.resetAt, allowed.limit, allowed.remaining);
}

async function readReusableAudit(
  projectId: string,
  target: string,
  maxPages: number,
  ttl: number,
): Promise<SavedSiteAudit | undefined> {
  const [recent] = await prisma.agentReport.findMany({
    where: {
      projectId,
      kind: SITE_AUDIT_KIND,
      OR: [
        {
          cacheReuseUntil: { gt: new Date() },
          createdAt: { gt: new Date(Date.now() - ttl * 1000) },
        },
        {
          cacheReuseUntil: null,
          createdAt: { gt: new Date(Date.now() - Math.min(ttl, 300) * 1000) },
        },
      ],
    },
    select: { publicId: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  });
  if (!recent) return undefined;
  const saved = await getAgentReport({ projectId, reportId: recent.publicId });
  const parsed = siteAuditResultSchema.safeParse(saved?.body);
  if (!parsed.success || parsed.data.limits.maxPages !== maxPages || parsed.data.target !== target)
    return undefined;
  const live =
    saved?.provenance?.source === "bounded_http_crawl_worker"
      ? await readSiteAuditRunReport(projectId, recent.publicId, parsed.data)
      : null;
  return {
    id: recent.publicId,
    createdAt: recent.createdAt.toISOString(),
    cached: true,
    result: live?.result ?? parsed.data,
    ...(live ? { run: live.run } : {}),
  };
}
export async function readSiteAudit(projectId: string, reportId: string) {
  const report = await getAgentReport({ projectId, reportId });
  if (!report || report.kind !== SITE_AUDIT_KIND) return null;
  const result = siteAuditResultSchema.safeParse(report.body);
  if (!result.success) return null;
  const live =
    report.provenance?.source === "bounded_http_crawl_worker"
      ? await readSiteAuditRunReport(projectId, reportId, result.data)
      : null;
  return {
    id: report.id,
    createdAt: report.createdAt,
    cached: true,
    result: live?.result ?? result.data,
    ...(live ? { run: live.run } : {}),
  };
}
export async function listSiteAudits(projectId: string) {
  return listAgentReports({ projectId, kind: SITE_AUDIT_KIND, limit: 30 });
}

export async function readSiteAuditScheduleMeta(projectId: string) {
  const row = await prisma.projectOverviewSchedule.findUnique({
    where: { projectId },
    select: { siteAuditCadence: true, siteAuditMaxPages: true },
  });
  return row
    ? { cadence: row.siteAuditCadence, maxPages: row.siteAuditMaxPages }
    : { cadence: "off", maxPages: null };
}

export async function readSiteAuditHealthTrend(projectId: string) {
  const rows = await prisma.projectOverviewMetricPoint.findMany({
    where: { projectId, source: "site_audit", healthScore: { not: null } },
    orderBy: { capturedAt: "asc" },
    take: 12,
    select: { capturedAt: true, healthScore: true },
  });
  return rows.flatMap((row) =>
    row.healthScore === null
      ? []
      : [{ capturedAt: row.capturedAt.toISOString(), healthScore: row.healthScore }],
  );
}
