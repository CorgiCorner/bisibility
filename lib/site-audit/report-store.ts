import "server-only";
import type { Prisma, SiteAuditRun } from "@/lib/generated/prisma/client";
import { collectSiteAuditIssueOverview } from "./issue-evidence";
import { auditPageEvidence } from "./page-evidence";
import type { CrawlStopReason } from "./run-contract";
import { auditRunSummary } from "./summary";

export async function saveSiteAuditSummary(tx: Prisma.TransactionClient, run: SiteAuditRun) {
  // Resolve sampled broken links against every persisted page, including later batches.
  await tx.$executeRaw`
    WITH latest AS MATERIALIZED (
      SELECT DISTINCT ON (observed.url) observed.url, (facts->>'status')::integer AS status
      FROM site_audit_pages
      CROSS JOIN LATERAL (VALUES (facts->>'url'), (facts->>'finalUrl')) AS observed(url)
      WHERE "runId" = ${run.id} AND facts->>'status' IS NOT NULL
      ORDER BY observed.url, ordinal DESC
    ), broken AS (
      SELECT p.id, COUNT(DISTINCT link.url)::integer AS count
      FROM site_audit_pages p
      CROSS JOIN LATERAL jsonb_array_elements_text(p.facts->'internalLinks') AS link(url)
      JOIN latest f ON f.url = link.url AND f.status >= 400 AND f.status <> 429
      WHERE p."runId" = ${run.id} GROUP BY p.id
    ), revised AS (
      SELECT p.id, COALESCE(broken.count, 0) AS count
      FROM site_audit_pages p LEFT JOIN broken ON p.id = broken.id
      WHERE p."runId" = ${run.id}
        AND (broken.id IS NOT NULL OR p.facts->'issues' @> '[{"code":"broken_internal_link"}]')
    )
    UPDATE site_audit_pages p SET facts = jsonb_set(p.facts, '{issues}',
      (SELECT COALESCE(jsonb_agg(issue), '[]'::jsonb) FROM (
        SELECT issue FROM jsonb_array_elements(p.facts->'issues') AS issue
        WHERE issue->>'code' <> 'broken_internal_link' LIMIT 19
      ) existing) || CASE WHEN revised.count = 0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
        'code', 'broken_internal_link', 'severity', 'warning',
        'message', revised.count || ' sampled internal links returned HTTP errors.')) END)
    FROM revised WHERE p.id = revised.id`;
  const evidence = await auditPageEvidence(tx, run.id);
  const issueOverview = await collectSiteAuditIssueOverview(tx, run.id);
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
  await tx.agentReport.update({
    where: { id: run.reportId },
    data: {
      body: { ...body, issueOverview } as Prisma.InputJsonValue,
      cacheReuseUntil: run.stopReason === "finished" ? new Date(now.getTime() + 300_000) : now,
    },
  });
}
