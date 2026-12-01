import "server-only";

import { prisma } from "@/lib/db/prisma";
import type { SiteAuditRetention, SiteAuditRun } from "@/lib/generated/prisma/client";
import { isSiteAuditSummaryExpired, siteAuditResumeUntil } from "./retention";

type RunCounters = Pick<
  SiteAuditRun,
  | "state"
  | "stopReason"
  | "pagesCrawled"
  | "budgetPages"
  | "requests"
  | "startedAt"
  | "completedAt"
  | "discoveryLimited"
>;

export function runProgress(run: RunCounters, resumeUntil?: Date | null) {
  return {
    state: run.state,
    stopReason: run.stopReason,
    pagesCrawled: run.pagesCrawled,
    budgetPages: run.budgetPages,
    requests: run.requests,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    ...(run.discoveryLimited ? { discoveryLimited: true } : {}),
    ...(resumeUntil && resumeUntil <= new Date() ? { resumeExpired: true } : {}),
  };
}

export async function readSiteAuditRun(projectId: string, publicId: string) {
  type ProgressRow = RunCounters &
    Pick<SiteAuditRun, "updatedAt"> &
    Pick<SiteAuditRetention, "frontierPurgedAt" | "frontierUntil" | "summaryUntil"> & {
      enrolled: boolean;
    };
  const [run] = await prisma.$queryRaw<ProgressRow[]>`
    SELECT run.state, run."stopReason", run."pagesCrawled", run."budgetPages", run.requests,
      run."startedAt", run."completedAt", run."discoveryLimited", run."updatedAt",
      policy."reportId" IS NOT NULL AS enrolled, policy."frontierPurgedAt",
      policy."frontierUntil", policy."summaryUntil"
    FROM site_audit_runs run LEFT JOIN site_audit_retention policy ON policy."reportId" = run."reportId"
    WHERE run."projectId" = ${projectId} AND run."publicId" = ${publicId}
  `;
  if (!run || isSiteAuditSummaryExpired(run)) return null;
  return runProgress(run, siteAuditResumeUntil(run, run.enrolled ? run : null));
}
