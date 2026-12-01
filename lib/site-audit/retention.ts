import "server-only";

import type { Prisma, SiteAuditRun } from "@/lib/generated/prisma/client";

const DAY_MS = 86_400_000;

type StoppableRun = Pick<SiteAuditRun, "state" | "stopReason" | "completedAt" | "updatedAt">;
type ResumeRetention = { frontierPurgedAt: Date | null; frontierUntil: Date | null };

export function siteAuditResumeUntil(run: StoppableRun, retention?: ResumeRetention | null) {
  if (!retention || !["paused", "stopped", "failed", "cancelled"].includes(run.state)) return null;
  if (run.stopReason === "discovery_limit") return null;
  const stoppedAt = run.completedAt ?? run.updatedAt;
  return (
    retention.frontierPurgedAt ??
    retention.frontierUntil ??
    siteAuditRetentionDates(stoppedAt, true).frontierUntil
  );
}

export function isSiteAuditSummaryExpired(retention?: { summaryUntil: Date | null } | null) {
  return retention?.summaryUntil != null && retention.summaryUntil <= new Date();
}

function nextYear(date: Date) {
  const when = new Date(date);
  when.setUTCDate(1);
  when.setUTCFullYear(date.getUTCFullYear() + 1);
  const monthEnd = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth() + 1, 0));
  when.setUTCDate(Math.min(date.getUTCDate(), monthEnd.getUTCDate()));
  return when;
}

export function siteAuditRetentionDates(at: Date, resumable: boolean) {
  return {
    frontierUntil: new Date(at.getTime() + (resumable ? 7 * DAY_MS : 0)),
    detailsUntil: new Date(at.getTime() + 30 * DAY_MS),
    summaryUntil: nextYear(at),
  };
}

export async function siteAuditRetentionEnabled(db: Prisma.TransactionClient, at: Date) {
  const setting = await db.instanceSetting.findUnique({
    where: { key: "siteAudit.retentionStartsAt" },
    select: { value: true },
  });
  const start = setting ? Date.parse(setting.value) : Number.NaN;
  return Number.isFinite(start) && at.getTime() >= start;
}

export function expiredSiteAuditDetailsAt(
  retention?: { detailsUntil: Date | null; detailsPurgedAt: Date | null } | null,
  now = new Date(),
) {
  const until = retention?.detailsPurgedAt ?? retention?.detailsUntil;
  return until && until <= now ? until : undefined;
}
