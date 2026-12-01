import "server-only";
import { prisma } from "@/lib/db/prisma";
import { assertProjectWritable } from "@/lib/deployment/project-write-mode";
import { requireTrackedDomain } from "@/lib/projects/tracked-domain";
import { SchedulerDisabledError } from "@/lib/scheduler/driver";
import { readSiteAuditIssuePages } from "./issue-evidence";
import {
  MAX_RECHECK_TARGETS,
  SITE_AUDIT_RECHECK_KIND,
  type SiteAuditRecheckInput,
  type SiteAuditRecheckProgress,
  siteAuditRecheckResult,
} from "./recheck-contract";
import { expiredSiteAuditDetailsAt } from "./retention";
import { createSiteAuditRun } from "./runs";
import { authorizeSiteAuditRun } from "./service";
import { auditTarget } from "./target";
import { siteAuditWorkerAvailable } from "./worker-config";

export async function startSiteAuditRecheck(
  project: { id: string; domain: string | null; writeMode?: unknown },
  actorId: string,
  request: SiteAuditRecheckInput,
): Promise<SiteAuditRecheckProgress | null> {
  assertProjectWritable(project);
  if (request.issue === "other") return null;
  if (!(await siteAuditWorkerAvailable())) throw new SchedulerDisabledError();
  const domain = requireTrackedDomain(project);
  const matches = await readSiteAuditIssuePages({
    projectId: project.id,
    publicId: request.reportId,
    issue: request.issue,
    expectedAt: request.expectedAt,
    pageUrl: request.pageUrl,
    after: 0,
  });
  const finding = matches?.pages[0];
  if (finding?.page.url !== request.pageUrl) return null;
  const brokenLinks = finding.brokenLinks.slice(0, MAX_RECHECK_TARGETS + 1);
  await authorizeSiteAuditRun(project.id);
  const saved = await createSiteAuditRun({
    projectId: project.id,
    actorId,
    domain,
    target: auditTarget(domain).href,
    requestedPages: 1 + Math.min(MAX_RECHECK_TARGETS, brokenLinks.length),
    recheck: { ...request, finalUrl: finding.page.finalUrl, brokenLinks },
  });
  return { state: saved.run.state === "queued" ? "queued" : "not_checked" };
}

export async function readSiteAuditRecheck(
  projectId: string,
  request: SiteAuditRecheckInput,
): Promise<SiteAuditRecheckProgress | null> {
  const report = await prisma.agentReport.findFirst({
    where: {
      projectId,
      kind: SITE_AUDIT_RECHECK_KIND,
      AND: Object.entries(request).map(([field, value]) => ({
        provenance: { path: ["recheck", field], equals: value },
      })),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { body: true, siteAuditRetention: true, siteAuditRun: { select: { state: true } } },
  });
  if (!report?.siteAuditRun || expiredSiteAuditDetailsAt(report.siteAuditRetention)) return null;
  const { state } = report.siteAuditRun;
  if (state === "queued" || state === "running") return { state };
  if (state !== "complete") return { state: "not_checked" };
  const result = siteAuditRecheckResult.safeParse(report.body);
  return result.success ? { state: "resolved", result: result.data } : { state: "not_checked" };
}
