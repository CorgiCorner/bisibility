import "server-only";

import { Prisma, type PrismaClient } from "@/lib/generated/prisma/client";
import { expireSiteAuditCrawl } from "./budget-extension";
import { collectSiteAuditIssueOverview } from "./issue-evidence";

const PAGE_CHUNK = 2_000;
const expiryColumns = {
  frontier: Prisma.sql`"frontierUntil"`,
  details: Prisma.sql`"detailsUntil"`,
  summary: Prisma.sql`"summaryUntil"`,
};
type Expiry = keyof typeof expiryColumns;

async function pickDueReport(tx: Prisma.TransactionClient, phase: Expiry, now: Date) {
  const column = expiryColumns[phase];
  const readyForSummary =
    phase === "summary"
      ? Prisma.sql`AND policy."frontierUntil" IS NULL AND policy."detailsUntil" IS NULL`
      : Prisma.empty;
  const [candidate] = await tx.$queryRaw<{ reportId: string; runId: string | null }[]>`
    SELECT policy."reportId", run.id AS "runId"
    FROM site_audit_retention policy LEFT JOIN site_audit_runs run ON run."reportId" = policy."reportId"
    WHERE policy.${column} <= ${now} AND (run.id IS NULL OR run.state NOT IN ('queued', 'running'))
    ${readyForSummary}
    ORDER BY policy.${column}, policy."reportId" LIMIT 1
  `;
  if (!candidate) return;
  let pagesCrawled: number | null = null;
  if (candidate.runId) {
    const [locked] = await tx.$queryRaw<{ pagesCrawled: number }[]>`
      SELECT "pagesCrawled" FROM site_audit_runs WHERE id = ${candidate.runId}
        AND state NOT IN ('queued', 'running') FOR UPDATE SKIP LOCKED
    `;
    if (!locked) return;
    pagesCrawled = locked.pagesCrawled;
  }
  const [policy] = await tx.$queryRaw<{ until: Date }[]>`
    SELECT ${column} AS until FROM site_audit_retention
    WHERE "reportId" = ${candidate.reportId} AND ${column} <= ${now} FOR UPDATE SKIP LOCKED
  `;
  return policy ? { ...candidate, until: policy.until, pagesCrawled } : undefined;
}

async function purgeOne(db: PrismaClient, phase: Expiry, now: Date) {
  return db.$transaction(async (tx) => {
    const report = await pickDueReport(tx, phase, now);
    if (!report) return false;
    if (phase === "frontier") {
      if (report.runId) {
        await expireSiteAuditCrawl(tx, report.runId);
        const removed = await tx.$executeRaw`
          DELETE FROM site_audit_frontier WHERE id IN (
            SELECT id FROM site_audit_frontier WHERE "runId" = ${report.runId} LIMIT ${PAGE_CHUNK}
          )
        `;
        if (removed === PAGE_CHUNK) return true;
      }
      await tx.siteAuditRetention.update({
        where: { reportId: report.reportId },
        data: { frontierPurgedAt: report.until, frontierUntil: null },
      });
    } else if (phase === "details") {
      const [updated] = await tx.$queryRaw<{ needsOverview: boolean }[]>`
        UPDATE agent_reports SET body = CASE WHEN kind = 'site_audit' THEN
          (body - 'pages') || jsonb_build_object('pages', '[]'::jsonb, 'detailsExpiredAt', ${report.until.toISOString()}::text)
          ELSE (body - 'targets' - 'observedStatus') || jsonb_build_object('targets', '[]'::jsonb) END,
          provenance = CASE WHEN kind = 'site_audit_recheck' THEN provenance - 'recheck' ELSE provenance END
        WHERE id = ${report.reportId} AND kind IN ('site_audit', 'site_audit_recheck')
        RETURNING kind = 'site_audit' AND NOT (body ? 'issueOverview') AS "needsOverview"
      `;
      if (report.runId) {
        if (
          updated?.needsOverview &&
          (await tx.siteAuditPage.count({ where: { runId: report.runId } })) === report.pagesCrawled
        ) {
          const overview = await collectSiteAuditIssueOverview(tx, report.runId);
          await tx.$executeRaw`
            UPDATE agent_reports
            SET body = jsonb_set(body, '{issueOverview}', ${JSON.stringify(overview)}::jsonb)
            WHERE id = ${report.reportId}
          `;
        }
        const removed = await tx.$executeRaw`
          DELETE FROM site_audit_pages WHERE id IN (
            SELECT id FROM site_audit_pages WHERE "runId" = ${report.runId} LIMIT ${PAGE_CHUNK}
          )
        `;
        if (removed === PAGE_CHUNK) return true;
      }
      await tx.siteAuditRetention.update({
        where: { reportId: report.reportId },
        data: { detailsPurgedAt: report.until, detailsUntil: null },
      });
    } else {
      await tx.$executeRaw`
        DELETE FROM agent_reports WHERE id = ${report.reportId}
          AND kind IN ('site_audit', 'site_audit_recheck')
      `;
    }
    return true;
  });
}

export async function purgeExpiredSiteAudits(db: PrismaClient, now = new Date()) {
  // Repair missing deadlines on imported or pre-migration data before purging.
  await db.$executeRaw`
    WITH finished AS (
      SELECT policy."reportId", run.state, run."stopReason",
        COALESCE(run."completedAt", run."updatedAt") AS ended
      FROM site_audit_retention policy JOIN site_audit_runs run ON run."reportId" = policy."reportId"
      WHERE policy."detailsUntil" IS NULL AND policy."detailsPurgedAt" IS NULL
        AND run.state NOT IN ('queued', 'running')
      ORDER BY policy."reportId" LIMIT 25 FOR UPDATE OF run SKIP LOCKED
    )
    UPDATE site_audit_retention policy SET
      "frontierUntil" = finished.ended + CASE WHEN finished.state = 'complete'
        OR finished."stopReason" = 'discovery_limit' THEN INTERVAL '0 days' ELSE INTERVAL '7 days' END,
      "detailsUntil" = finished.ended + INTERVAL '30 days',
      "summaryUntil" = finished.ended + INTERVAL '12 months'
    FROM finished WHERE policy."reportId" = finished."reportId" AND policy."detailsUntil" IS NULL
      AND policy."detailsPurgedAt" IS NULL
  `;
  for (const phase of ["frontier", "details", "summary"] as const) {
    for (let count = 0; count < 8; count++) {
      if (!(await purgeOne(db, phase, now))) break;
    }
  }
}
