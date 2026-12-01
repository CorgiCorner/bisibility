import "server-only";

import { prisma } from "@/lib/db/prisma";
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
) {
  const run = await readSiteAuditRunForPages(projectId, publicId);
  if (!run) return null;
  if (expiredSiteAuditDetailsAt(run.report?.siteAuditRetention)) return { pages: [], next: null };
  const rows = await prisma.siteAuditPage.findMany({
    where: { runId: run.id, ordinal: { gt: after } },
    orderBy: { ordinal: "asc" },
    take: 16,
    select: { ordinal: true, facts: true },
  });
  const page = rows.slice(0, 15);
  return {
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
