import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { SEARCH_INSIGHTS_AI_SOURCE } from "@/lib/search-insights/constants";
import { SEARCH_INSIGHTS_SOURCE } from "@/lib/search-insights/sync/credentials";

type LatestRankings = { lastCheckedAt: Date | null; projectId: string };
type LatestRankRun = {
  finishedAt: Date | null;
  outcome: string | null;
  projectId: string;
  status: string;
};
type TrafficRun = {
  connectionId: string;
  errorClass: string | null;
  lastSuccessAt: Date | null;
  startedAt: Date | null;
  status: string | null;
};
type IndexingDay = {
  checked: number;
  failed: number;
  projectId: string;
  recordedAt: Date;
  stop: string | null;
};
type LatestAudit = {
  lastSuccessAt: Date | null;
  latestRunAt: Date | null;
  projectId: string;
  state: string | null;
  stopReason: string | null;
};

/**
 * Every read covers all requested projects at once, so the number of statements does not grow
 * with the number of projects. The lateral joins stop at the first index entry per key.
 */
export async function readDataSourceRows(projectIds: string[]) {
  const ids = Prisma.sql`unnest(${projectIds}::text[]) AS p(id)`;
  const inProjects = { projectId: { in: projectIds } };
  const [
    connections,
    imports,
    keywords,
    settings,
    pauses,
    aiPartitions,
    rankings,
    rankRuns,
    trafficRuns,
    indexingDays,
    audits,
  ] = await Promise.all([
    prisma.providerConnection.findMany({
      orderBy: [{ priority: "asc" }, { provider: "asc" }],
      select: {
        credentialsEncrypted: true,
        enabled: true,
        firstSyncFinishedAt: true,
        firstSyncRequestedAt: true,
        id: true,
        projectId: true,
        provider: true,
        status: true,
      },
      where: { ...inProjects, enabled: true, kind: "analytics" },
    }),
    prisma.searchAnalyticsImport.findMany({
      select: {
        lastErrorClass: true,
        lastSyncFinishedAt: true,
        pausedReason: true,
        projectId: true,
        property: true,
        state: true,
        syncRequestedAt: true,
      },
      where: { ...inProjects, source: SEARCH_INSIGHTS_SOURCE },
    }),
    prisma.keyword.findMany({
      select: {
        id: true,
        projectId: true,
        schedule: {
          select: {
            cronExpression: true,
            frequency: true,
            jitterMinutes: true,
            nextCheckAt: true,
            timezone: true,
          },
        },
      },
      where: { ...inProjects, archivedAt: null },
    }),
    prisma.project.findMany({
      select: {
        defaults: {
          select: {
            cronExpression: true,
            frequency: true,
            inspectionBudgetMode: true,
            inspectionDailyLimit: true,
            jitterMinutes: true,
            nextCheckAt: true,
            timezone: true,
          },
        },
        id: true,
        ownerId: true,
        overviewSchedule: { select: { lastSiteAuditAt: true, siteAuditCadence: true } },
      },
      where: { id: { in: projectIds } },
    }),
    prisma.projectSyncPause.findMany({
      select: { kind: true, projectId: true },
      where: inProjects,
    }),
    prisma.searchAnalyticsSyncPartition.groupBy({
      _max: { fetchedAt: true },
      by: ["projectId", "property"],
      where: { ...inProjects, source: SEARCH_INSIGHTS_AI_SOURCE },
    }),
    prisma.$queryRaw<LatestRankings[]>`
      SELECT k."projectId", max(c."checkedAt") AS "lastCheckedAt"
      FROM keywords k
      CROSS JOIN LATERAL (
        SELECT r."checkedAt" FROM rank_checks r
        WHERE r."keywordId" = k.id AND r.status::text = 'completed'
        ORDER BY r."checkedAt" DESC, r.id DESC LIMIT 1
      ) c
      WHERE k."projectId" = ANY(${projectIds}::text[]) AND k."archivedAt" IS NULL
      GROUP BY k."projectId"`,
    prisma.$queryRaw<LatestRankRun[]>`
      SELECT p.id AS "projectId", r.status, r.outcome, r."finishedAt"
      FROM ${ids}
      CROSS JOIN LATERAL (
        SELECT status, outcome, "finishedAt" FROM rank_check_runs
        WHERE "projectId" = p.id AND "deletedAt" IS NULL
          AND status IN ('queued', 'running', 'completed')
        ORDER BY "createdAt" DESC, id DESC LIMIT 1
      ) r`,
    prisma.$queryRaw<TrafficRun[]>`
      SELECT c.id AS "connectionId", latest.status, latest."errorClass", latest."startedAt",
        success."finishedAt" AS "lastSuccessAt"
      FROM provider_connections c
      LEFT JOIN LATERAL (
        SELECT status, "errorClass", "startedAt" FROM operational_runs
        WHERE "projectId" = c."projectId" AND provider = c.provider
          AND "connectionId" = c.id AND kind = 'traffic_sync'
        ORDER BY "startedAt" DESC LIMIT 1
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT "finishedAt" FROM operational_runs
        WHERE "projectId" = c."projectId" AND provider = c.provider
          AND "connectionId" = c.id AND kind = 'traffic_sync'
          AND status IN ('succeeded_with_data', 'succeeded_empty')
        ORDER BY "startedAt" DESC LIMIT 1
      ) success ON true
      WHERE c."projectId" = ANY(${projectIds}::text[]) AND c.kind::text = 'analytics'`,
    prisma.$queryRaw<IndexingDay[]>`
      SELECT p.id AS "projectId", d."recordedAt", d.checked, d.failed, d.stop
      FROM ${ids}
      CROSS JOIN LATERAL (
        SELECT "recordedAt", checked, failed, stop FROM page_indexing_days
        WHERE "projectId" = p.id ORDER BY date DESC LIMIT 1
      ) d`,
    prisma.$queryRaw<LatestAudit[]>`
      SELECT p.id AS "projectId", latest.state, latest."stopReason",
        latest."createdAt" AS "latestRunAt",
        greatest(done."completedAt", inline."createdAt") AS "lastSuccessAt"
      FROM ${ids}
      LEFT JOIN LATERAL (
        SELECT state, "stopReason", "createdAt" FROM site_audit_runs
        WHERE "projectId" = p.id ORDER BY "createdAt" DESC, id DESC LIMIT 1
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT "completedAt" FROM site_audit_runs
        WHERE "projectId" = p.id AND state IN ('complete', 'stopped') AND "pagesCrawled" > 0
        ORDER BY "createdAt" DESC, id DESC LIMIT 1
      ) done ON true
      -- Audits small enough to finish in the request have a report and no run row.
      LEFT JOIN LATERAL (
        SELECT a."createdAt" FROM agent_reports a
        WHERE a."projectId" = p.id AND a.kind = 'site_audit'
          AND NOT EXISTS (SELECT 1 FROM site_audit_runs s WHERE s."reportId" = a.id)
        ORDER BY a."createdAt" DESC, a.id DESC LIMIT 1
      ) inline ON true`,
  ]);
  return {
    aiPartitions,
    audits,
    connections,
    imports,
    indexingDays,
    keywords,
    pauses,
    rankings,
    rankRuns,
    settings,
    trafficRuns,
  };
}

export type DataSourceRows = Awaited<ReturnType<typeof readDataSourceRows>>;
