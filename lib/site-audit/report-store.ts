import "server-only";
import type { Prisma, SiteAuditRun } from "@/lib/generated/prisma/client";
import { attachAuditDiff, computeSiteAuditHealthScore } from "./audit-diff";
import { runSiteAuditGraphPostPass } from "./graph-postpass";
import { collectSiteAuditIssueOverview } from "./issue-evidence";
import { enrichIssueGroupsWithImpact } from "./issue-impact";
import { siteAuditIssueOverview } from "./issue-overview";
import { auditPageEvidence } from "./page-evidence";
import type { CrawlStopReason } from "./run-contract";
import { siteAuditResultSchema } from "./schema";
import { auditRunSummary } from "./summary";

export async function saveSiteAuditSummary(tx: Prisma.TransactionClient, run: SiteAuditRun) {
  await runSiteAuditGraphPostPass(tx, run);
  const evidence = await auditPageEvidence(tx, run.id);
  let issueOverview = await collectSiteAuditIssueOverview(tx, run.id);
  const now = run.completedAt ?? new Date();
  const body = auditRunSummary({
    target: run.target,
    startedAt: run.startedAt ?? run.createdAt,
    completedAt: now,
    budgetPages: run.budgetPages,
    requests: run.requests,
    stopReason: (run.stopReason ?? "time_limit") as CrawlStopReason,
    discoveryLimited: run.discoveryLimited,
    ...evidence,
  });

  const healthScore =
    body.summary.healthScore ??
    computeSiteAuditHealthScore(body.summary.pages, body.summary.errors);

  const enrichedGroups = await enrichIssueGroupsWithImpact(tx, {
    projectId: run.projectId,
    runId: run.id,
    groups: issueOverview.groups,
    now,
  });
  issueOverview = { ...issueOverview, groups: enrichedGroups };

  const currentReport = await tx.agentReport.findUnique({
    where: { id: run.reportId },
    select: { kind: true, createdAt: true },
  });

  if (currentReport?.kind === "site_audit") {
    const previousReport = await tx.agentReport.findFirst({
      where: {
        projectId: run.projectId,
        kind: "site_audit",
        id: { not: run.reportId },
        createdAt: { lt: currentReport.createdAt },
        siteAuditRun: { is: { state: { in: ["complete", "stopped"] }, pagesCrawled: { gt: 0 } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { publicId: true, body: true },
    });
    if (previousReport?.body) {
      const prevBody = siteAuditResultSchema.safeParse(previousReport.body);
      const prevOverview = siteAuditIssueOverview.safeParse(
        (previousReport.body as { issueOverview?: unknown })?.issueOverview,
      );
      if (prevBody.success && prevOverview.success) {
        issueOverview = attachAuditDiff(issueOverview, healthScore, {
          reportId: previousReport.publicId,
          completedAt: prevBody.data.completedAt,
          pages: prevBody.data.summary.pages,
          errors: prevBody.data.summary.errors,
          healthScore: prevBody.data.summary.healthScore,
          groups: prevOverview.data.groups,
        });
      }
    }

    if (evidence.totals.pages > 0) {
      await tx.projectOverviewMetricPoint.create({
        data: {
          projectId: run.projectId,
          source: "site_audit",
          capturedAt: now,
          healthScore,
        },
      });
    }
  }

  await tx.agentReport.update({
    where: { id: run.reportId },
    data: {
      body: { ...body, issueOverview } as Prisma.InputJsonValue,
      cacheReuseUntil: run.stopReason === "finished" ? new Date(now.getTime() + 300_000) : now,
    },
  });
}
