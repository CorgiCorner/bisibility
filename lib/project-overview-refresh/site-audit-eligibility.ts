import "server-only";

import { prisma } from "@/lib/db/prisma";
import { readSiteAuditPageLimit } from "@/lib/site-audit/budget-extension";

const FREE_INACTIVE_PAUSE_DAYS = 60;
const AUTO_SCHEDULE_UNSPECIFIED_CAP = 1_000;

export type ScheduledSiteAuditEligibility =
  | { status: "run"; requestedPages: number }
  | {
      status: "skip";
      reason: "unverified_free" | "free_inactive_60d" | "already_running" | "paused" | "limit_zero";
    };

export async function resolveScheduledSiteAuditEligibility(input: {
  project: {
    id: string;
    publicId: string;
    name: string;
    domain: string;
    ownerId: string;
    updatedAt: Date;
  };
  schedule: {
    id: string;
    siteAuditMaxPages: number | null;
    siteAuditPausedReason: string | null;
    siteAuditPauseNotifiedAt: Date | null;
  } | null;
  isCloud: boolean;
  isVerified: boolean;
  hasPaidCoverage: boolean;
  defaultMaxPages: number;
  now: Date;
  onFreeDormancyPause?: (args: {
    ownerId: string;
    projectId: string;
    projectPublicId: string;
    projectName: string;
    domain: string;
    now: Date;
  }) => Promise<void>;
}): Promise<ScheduledSiteAuditEligibility> {
  const { project, schedule, isCloud, isVerified, hasPaidCoverage, defaultMaxPages, now } = input;
  if (schedule?.siteAuditPausedReason) {
    return { status: "skip", reason: "paused" };
  }

  if (isCloud && !hasPaidCoverage) {
    if (!isVerified) {
      return { status: "skip", reason: "unverified_free" };
    }
    const dormant = await isFreeAccountDormant(project.ownerId, project.updatedAt, now);
    if (dormant) {
      if (schedule) {
        const shouldNotify = !schedule.siteAuditPauseNotifiedAt;
        await prisma.projectOverviewSchedule.update({
          where: { id: schedule.id },
          data: {
            siteAuditCadence: "off",
            siteAuditPausedReason: "free_inactive_60d",
            ...(shouldNotify ? { siteAuditPauseNotifiedAt: now } : {}),
          },
        });
        if (shouldNotify && input.onFreeDormancyPause) {
          await input
            .onFreeDormancyPause({
              ownerId: project.ownerId,
              projectId: project.id,
              projectPublicId: project.publicId,
              projectName: project.name,
              domain: project.domain,
              now,
            })
            .catch(() => undefined);
        }
      }
      return { status: "skip", reason: "free_inactive_60d" };
    }
  }

  const activeRuns = await prisma.siteAuditRun.count({
    where: { projectId: project.id, state: { in: ["queued", "running"] } },
  });
  if (activeRuns > 0) {
    return { status: "skip", reason: "already_running" };
  }

  const planLimit = await readSiteAuditPageLimit(project.id);
  if (planLimit <= 0) {
    return { status: "skip", reason: "limit_zero" };
  }

  const requested =
    schedule?.siteAuditMaxPages !== null && schedule?.siteAuditMaxPages !== undefined
      ? schedule.siteAuditMaxPages
      : Math.max(defaultMaxPages, Math.min(planLimit, AUTO_SCHEDULE_UNSPECIFIED_CAP));

  return {
    status: "run",
    requestedPages: Math.max(1, Math.min(requested, planLimit)),
  };
}

async function isFreeAccountDormant(
  ownerId: string,
  projectUpdatedAt: Date,
  now: Date,
): Promise<boolean> {
  const [latestSession, latestAudit] = await Promise.all([
    prisma.session.findFirst({
      where: { userId: ownerId },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
    prisma.auditLog.findFirst({
      where: { actorId: ownerId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const latestMs = Math.max(
    projectUpdatedAt.getTime(),
    latestSession?.updatedAt.getTime() ?? 0,
    latestAudit?.createdAt.getTime() ?? 0,
  );
  return now.getTime() - latestMs > FREE_INACTIVE_PAUSE_DAYS * 24 * 60 * 60 * 1000;
}
