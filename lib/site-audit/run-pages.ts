import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { expiredSiteAuditDetailsAt, isSiteAuditSummaryExpired } from "./retention";
import { pageSchema } from "./schema";

export async function listSiteAuditRunPages(
  projectId: string,
  publicId: string,
  offset: number,
  limit: number,
) {
  const run = await readSiteAuditRunForPages(projectId, publicId);
  if (!run) return null;
  if (expiredSiteAuditDetailsAt(run.report?.siteAuditRetention))
    return { pages: [], offset, nextOffset: null };
  const rows = await prisma.siteAuditPage.findMany({
    where: { runId: run.id },
    orderBy: { ordinal: "asc" },
    skip: offset,
    take: limit + 1,
  });
  return {
    pages: rows.slice(0, limit).map((row) => pageSchema.parse(row.facts)),
    offset,
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

export async function listSiteAuditRunPageSlice(
  projectId: string,
  publicId: string,
  after: number,
  filters: { onlyWithIssues?: boolean; urlQuery?: string } = {},
) {
  const run = await readSiteAuditRunForPages(projectId, publicId);
  if (!run) return null;
  if (expiredSiteAuditDetailsAt(run.report?.siteAuditRetention)) return { pages: [], next: null };
  const queryLower = (filters.urlQuery ?? "").trim().toLowerCase();
  const whereUrl = queryLower
    ? Prisma.sql`AND (
        strpos(lower(COALESCE(facts->>'url', '')), ${queryLower}) > 0
        OR strpos(lower(COALESCE(facts->>'finalUrl', '')), ${queryLower}) > 0
        OR strpos(lower(COALESCE(facts->>'title', '')), ${queryLower}) > 0
      )`
    : Prisma.empty;
  const whereIssuesAndUrl = Prisma.sql`
    ${
      filters.onlyWithIssues
        ? Prisma.sql`AND jsonb_array_length(COALESCE(facts->'issues', '[]'::jsonb)) > 0`
        : Prisma.empty
    }
    ${whereUrl}
  `;
  const [rows, countRows] = await Promise.all([
    filters.onlyWithIssues || queryLower
      ? prisma.$queryRaw<Array<{ ordinal: number; facts: unknown }>>`
          SELECT ordinal, facts
          FROM site_audit_pages
          WHERE "runId" = ${run.id}
            AND ordinal > ${after}
            ${whereIssuesAndUrl}
          ORDER BY ordinal ASC
          LIMIT 16`
      : prisma.siteAuditPage.findMany({
          where: { runId: run.id, ordinal: { gt: after } },
          orderBy: { ordinal: "asc" },
          take: 16,
          select: { ordinal: true, facts: true },
        }),
    prisma.$queryRaw<Array<{ affectedCount: number; matchingCount: number }>>`
      SELECT
        COUNT(*)::int AS "matchingCount",
        COUNT(*) FILTER (
          WHERE jsonb_array_length(COALESCE(facts->'issues', '[]'::jsonb)) > 0
        )::int AS "affectedCount"
      FROM site_audit_pages
      WHERE "runId" = ${run.id}
        ${whereUrl}`,
  ]);
  const page = rows.slice(0, 15);
  return {
    affectedPagesCount: countRows[0]?.affectedCount ?? 0,
    matchingPagesCount: countRows[0]?.matchingCount ?? 0,
    pages: page.map(({ facts }) => pageSchema.parse(facts)),
    next: rows.length > page.length ? (page.at(-1)?.ordinal ?? null) : null,
  };
}

async function readSiteAuditRunForPages(projectId: string, publicId: string) {
  const run = await prisma.siteAuditRun.findFirst({
    where: { projectId, publicId },
    select: { id: true, report: { select: { siteAuditRetention: true } } },
  });
  return isSiteAuditSummaryExpired(run?.report.siteAuditRetention) ? null : run;
}
