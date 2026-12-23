"use server";

import { getActionActor, requireProjectScope } from "@/lib/actions/_shared";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { writeAudit } from "@/lib/auth/audit";
import { prisma } from "@/lib/db/prisma";
import { deploymentMode } from "@/lib/deployment/deployment";
import { isProjectDomainVerified } from "@/lib/domain-verification/status";
import { resolveOwnersPaidCoverage } from "@/lib/operations/access-extension";
import { readOverviewRefreshPolicy } from "@/lib/project-overview-refresh/policy";
import {
  type OverviewRefreshPolicy,
  type ProjectBacklinksCadence,
  type ProjectDomainOverviewCadence,
  projectBacklinksCadenceSchema,
  projectDomainOverviewCadenceSchema,
  projectOverviewScheduleInputSchema,
  resolveDomainOverviewScheduleMode,
  type SiteAuditCadence,
} from "@/lib/project-overview-refresh/schema";
import { siteAuditWorkerAvailable } from "@/lib/site-audit/worker-config";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const readInputSchema = z.object({ projectId: z.string().trim().min(1).max(128) });

export type ProjectOverviewScheduleSnapshot = {
  projectId: string;
  domain: string;
  isCloud: boolean;
  isVerified: boolean;
  isPaid: boolean;
  siteAuditWorkerReady: boolean;
  policy: OverviewRefreshPolicy;
  schedule: {
    domainOverviewCadence: ProjectDomainOverviewCadence;
    backlinksCadence: ProjectBacklinksCadence;
    siteAuditCadence: SiteAuditCadence;
    siteAuditMaxPages: number | null;
    lastDomainOverviewAt: string | null;
    lastBacklinksAt: string | null;
    lastSiteAuditAt: string | null;
    lastStatus: string | null;
    lastErrorCode: string | null;
  };
};

async function buildScheduleSnapshot(projectPublicId: string, action: "read" | "update") {
  const actor = await getActionActor();
  const scope = await requireProjectScope(actor, action, projectPublicId, { type: "project" });
  const [project, policy, siteAuditWorkerReady] = await Promise.all([
    prisma.project.findUniqueOrThrow({
      where: { id: scope.id },
      select: {
        id: true,
        publicId: true,
        domain: true,
        ownerId: true,
        overviewSchedule: {
          select: {
            domainOverviewCadence: true,
            backlinksCadence: true,
            siteAuditCadence: true,
            siteAuditMaxPages: true,
            lastDomainOverviewAt: true,
            lastBacklinksAt: true,
            lastSiteAuditAt: true,
            lastStatus: true,
            lastErrorCode: true,
          },
        },
      },
    }),
    readOverviewRefreshPolicy(),
    siteAuditWorkerAvailable(),
  ]);

  const isCloud = deploymentMode() === "cloud";
  const isVerified =
    isCloud &&
    project.domain !== null &&
    (await isProjectDomainVerified(project.id, project.domain));
  const isPaid = isVerified
    ? (await resolveOwnersPaidCoverage([project.ownerId])).has(project.ownerId)
    : false;
  const row = project.overviewSchedule;
  const siteAuditCadence: SiteAuditCadence =
    row?.siteAuditCadence === "weekly" || row?.siteAuditCadence === "monthly"
      ? row.siteAuditCadence
      : "off";

  return {
    actor,
    scope,
    snapshot: {
      projectId: project.publicId,
      domain: project.domain ?? "",
      isCloud,
      isVerified,
      isPaid,
      siteAuditWorkerReady,
      policy,
      schedule: {
        domainOverviewCadence:
          projectDomainOverviewCadenceSchema.safeParse(row?.domainOverviewCadence).data ??
          "inherit",
        backlinksCadence:
          projectBacklinksCadenceSchema.safeParse(row?.backlinksCadence).data ?? "off",
        siteAuditCadence,
        siteAuditMaxPages: row?.siteAuditMaxPages ?? null,
        lastDomainOverviewAt: row?.lastDomainOverviewAt?.toISOString() ?? null,
        lastBacklinksAt: row?.lastBacklinksAt?.toISOString() ?? null,
        lastSiteAuditAt: row?.lastSiteAuditAt?.toISOString() ?? null,
        lastStatus: row?.lastStatus ?? null,
        lastErrorCode: row?.lastErrorCode ?? null,
      },
    } satisfies ProjectOverviewScheduleSnapshot,
  };
}

export async function readProjectOverviewScheduleAction(
  input: unknown,
): Promise<ProjectOverviewScheduleSnapshot> {
  const { projectId } = readInputSchema.parse(input);
  const { snapshot } = await buildScheduleSnapshot(projectId, "read");
  return snapshot;
}

export async function saveProjectOverviewScheduleAction(input: unknown) {
  const parsed = projectOverviewScheduleInputSchema.parse(input);
  const { actor, scope, snapshot } = await buildScheduleSnapshot(parsed.projectId, "update");

  const domainResolution = resolveDomainOverviewScheduleMode({
    cadence: parsed.domainOverviewCadence,
    isCloud: snapshot.isCloud,
    isVerified: snapshot.isVerified,
    isPaid: snapshot.isPaid,
    policy: snapshot.policy,
  });

  if (
    !snapshot.policy.allowProjectOptIn &&
    (domainResolution.funding === "project_provider" ||
      parsed.backlinksCadence !== "off" ||
      parsed.siteAuditCadence !== "off")
  ) {
    return { ok: false as const, reason: "opt_in_disabled" as const };
  }

  const nextDomainCadence: ProjectDomainOverviewCadence = parsed.domainOverviewCadence;
  const nextBacklinksCadence: ProjectBacklinksCadence = parsed.backlinksCadence;
  const nextSiteAuditCadence: SiteAuditCadence = parsed.siteAuditCadence;
  const nextSiteAuditMaxPages =
    nextSiteAuditCadence === "off"
      ? parsed.siteAuditMaxPages
      : (parsed.siteAuditMaxPages ?? snapshot.policy.defaultSiteAuditMaxPages);

  await prisma.$transaction(async (tx) => {
    await tx.projectOverviewSchedule.upsert({
      where: { projectId: scope.id },
      create: {
        projectId: scope.id,
        domainOverviewCadence: nextDomainCadence,
        backlinksCadence: nextBacklinksCadence,
        siteAuditCadence: nextSiteAuditCadence,
        siteAuditMaxPages: nextSiteAuditMaxPages,
      },
      update: {
        domainOverviewCadence: nextDomainCadence,
        backlinksCadence: nextBacklinksCadence,
        siteAuditCadence: nextSiteAuditCadence,
        siteAuditMaxPages: nextSiteAuditMaxPages,
        siteAuditPausedReason: null,
        siteAuditPauseNotifiedAt: null,
      },
    });
    await writeAudit(
      {
        actorId: actor.id,
        projectId: scope.id,
        targetId: scope.publicId,
        targetType: "project",
        action: "settings.overview_schedule.update",
        before: {
          domainOverviewCadence: snapshot.schedule.domainOverviewCadence,
          backlinksCadence: snapshot.schedule.backlinksCadence,
          siteAuditCadence: snapshot.schedule.siteAuditCadence,
          siteAuditMaxPages: snapshot.schedule.siteAuditMaxPages ?? 0,
        },
        after: {
          domainOverviewCadence: nextDomainCadence,
          backlinksCadence: nextBacklinksCadence,
          siteAuditCadence: nextSiteAuditCadence,
          siteAuditMaxPages: nextSiteAuditMaxPages ?? 0,
        },
      },
      tx,
    );
  });

  recordAppAction(actor);
  revalidatePath("/app/projects");
  return {
    ok: true as const,
    snapshot: {
      ...snapshot,
      schedule: {
        ...snapshot.schedule,
        domainOverviewCadence: nextDomainCadence,
        backlinksCadence: nextBacklinksCadence,
        siteAuditCadence: nextSiteAuditCadence,
        siteAuditMaxPages: nextSiteAuditMaxPages,
      },
    },
  };
}
