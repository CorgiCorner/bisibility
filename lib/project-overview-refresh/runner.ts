import "server-only";

import { analyzeBacklinks } from "@/lib/backlinks/service";
import { CapacityLimitError } from "@/lib/capacity/errors";
import { prisma } from "@/lib/db/prisma";
import { deploymentMode } from "@/lib/deployment/deployment";
import { analyzeDomainOverview } from "@/lib/domain-overview/service";
import { domainOverviewLocationCode } from "@/lib/domain-overview/target";
import { isProjectDomainVerified } from "@/lib/domain-verification/status";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import { resolveOwnersPaidCoverage } from "@/lib/operations/access-extension";
import { ensureVerifiedDomainOverviewSnapshot } from "@/lib/operations/verified-domain-snapshot-extension";
import { deliverSiteAuditPauseEmail } from "@/lib/site-audit/notify";
import { createSiteAuditRun } from "@/lib/site-audit/runs";
import { auditTarget } from "@/lib/site-audit/target";
import { siteAuditWorkerAvailable } from "@/lib/site-audit/worker-config";
import { readOverviewRefreshPolicy } from "./policy";
import {
  cadenceIntervalMs,
  type OverviewCadence,
  projectBacklinksCadenceSchema,
  projectDomainOverviewCadenceSchema,
  resolveDomainOverviewScheduleMode,
} from "./schema";
import { resolveScheduledSiteAuditEligibility } from "./site-audit-eligibility";

export type RefreshProjectOverviewResult = {
  status: "succeeded" | "skipped" | "failed";
  reason?: string;
};

const DEFAULT_LOCATION = {
  countryCode: "US",
  languageCode: "en",
  locationCode: 2840,
} as const;

function isDue(lastRunAt: Date | null | undefined, intervalMs: number | null, now: Date) {
  if (!intervalMs) return false;
  if (!lastRunAt) return true;
  return now.getTime() - lastRunAt.getTime() >= intervalMs;
}

function resolveScope(
  location:
    | {
        countryCode: string;
        kind: "city" | "country" | "region";
        primaryGeoCode: number | null;
        languageCode: string;
      }
    | undefined,
) {
  if (!location) return DEFAULT_LOCATION;
  const locationCode = domainOverviewLocationCode(location);
  const languageCode = location.languageCode?.trim().toLowerCase();
  if (!locationCode || !languageCode) return DEFAULT_LOCATION;
  return {
    countryCode: location.countryCode.trim().toUpperCase(),
    languageCode,
    locationCode,
  };
}

export async function refreshProjectOverview(
  projectId: string,
  now = new Date(),
): Promise<RefreshProjectOverviewResult> {
  const policy = await readOverviewRefreshPolicy();
  if (!policy.enabled) return { status: "skipped", reason: "disabled" };

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      publicId: true,
      name: true,
      domain: true,
      ownerId: true,
      isSample: true,
      writeMode: true,
      updatedAt: true,
      owner: { select: { deactivatedAt: true } },
      overviewSchedule: {
        select: {
          id: true,
          domainOverviewCadence: true,
          backlinksCadence: true,
          siteAuditCadence: true,
          siteAuditMaxPages: true,
          siteAuditPausedReason: true,
          siteAuditPauseNotifiedAt: true,
          lastDomainOverviewAt: true,
          lastBacklinksAt: true,
          lastSiteAuditAt: true,
        },
      },
      // The same market the verified-domain snapshot uses.
      markets: {
        where: { status: "active" },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: {
          location: {
            select: { countryCode: true, kind: true, primaryGeoCode: true, languageCode: true },
          },
        },
      },
    },
  });

  if (
    !project ||
    project.isSample ||
    project.writeMode !== "active" ||
    project.owner.deactivatedAt ||
    !project.domain?.trim()
  ) {
    return { status: "skipped", reason: "ineligible" };
  }

  const domain = project.domain.trim();
  const schedule = project.overviewSchedule;
  const isCloud = deploymentMode() === "cloud";
  const isVerified = isCloud && (await isProjectDomainVerified(project.id, domain));
  const hasPaidCoverage = isCloud
    ? (await resolveOwnersPaidCoverage([project.ownerId])).has(project.ownerId)
    : false;
  const isPaid = isVerified && hasPaidCoverage;

  const domainCadence =
    projectDomainOverviewCadenceSchema.safeParse(schedule?.domainOverviewCadence).data ?? "inherit";
  const backlinksCadence =
    projectBacklinksCadenceSchema.safeParse(schedule?.backlinksCadence).data ?? "off";
  const siteAuditCadence: OverviewCadence =
    schedule?.siteAuditCadence === "weekly" || schedule?.siteAuditCadence === "monthly"
      ? schedule.siteAuditCadence
      : "off";

  const domainResolution = resolveDomainOverviewScheduleMode({
    cadence: domainCadence,
    isCloud,
    isVerified,
    isPaid,
    policy,
  });

  const updates: {
    lastDomainOverviewAt?: Date;
    lastBacklinksAt?: Date;
    lastSiteAuditAt?: Date;
  } = {};
  let attempted = false;
  let errorCode: string | null = null;

  const domainIntervalMs = cadenceIntervalMs(domainResolution.effectiveCadence);
  if (
    domainResolution.effectiveCadence !== "off" &&
    domainIntervalMs &&
    isDue(schedule?.lastDomainOverviewAt, domainIntervalMs, now)
  ) {
    attempted = true;
    try {
      if (domainResolution.funding === "plan_included") {
        const res = await ensureVerifiedDomainOverviewSnapshot({
          projectId: project.id,
          method: "scheduled",
          ttlMs: domainIntervalMs,
        });
        if (res.status === "fetched") {
          updates.lastDomainOverviewAt = now;
        } else if (res.status === "failed") {
          errorCode = res.reason ?? "domain_overview_failed";
        }
      } else {
        const scope = resolveScope(project.markets[0]?.location);
        const res = await analyzeDomainOverview(
          { projectId: project.id, origin: { source: "worker" } },
          {
            target: domain,
            countryCode: scope.countryCode,
            languageCode: scope.languageCode,
            locationCode: scope.locationCode,
          },
        );
        if (res.ok) {
          updates.lastDomainOverviewAt = now;
        } else {
          errorCode = res.reason ?? "domain_overview_failed";
        }
      }
    } catch {
      errorCode = "domain_overview_error";
    }
  }

  const backlinksIntervalMs = cadenceIntervalMs("monthly");
  if (
    policy.allowProjectOptIn &&
    backlinksCadence === "monthly" &&
    backlinksIntervalMs &&
    isDue(schedule?.lastBacklinksAt, backlinksIntervalMs, now)
  ) {
    attempted = true;
    try {
      const res = await analyzeBacklinks(
        { projectId: project.id, origin: { source: "worker" } },
        { target: domain, resultLimit: 100, mode: "as_is" },
      );
      if (res.ok) {
        updates.lastBacklinksAt = now;
      } else {
        errorCode ??= res.reason ?? "backlinks_failed";
      }
    } catch {
      errorCode ??= "backlinks_error";
    }
  }

  const auditIntervalMs = cadenceIntervalMs(siteAuditCadence);
  if (
    policy.allowProjectOptIn &&
    siteAuditCadence !== "off" &&
    auditIntervalMs &&
    isDue(schedule?.lastSiteAuditAt, auditIntervalMs, now) &&
    (await siteAuditWorkerAvailable())
  ) {
    const eligibility = await resolveScheduledSiteAuditEligibility({
      project: {
        id: project.id,
        publicId: project.publicId,
        name: project.name,
        domain,
        ownerId: project.ownerId,
        updatedAt: project.updatedAt,
      },
      schedule,
      isCloud,
      isVerified,
      hasPaidCoverage,
      defaultMaxPages: policy.defaultSiteAuditMaxPages,
      now,
      onFreeDormancyPause: deliverSiteAuditPauseEmail,
    });
    if (eligibility.status === "run") {
      attempted = true;
      try {
        const target = auditTarget(domain);
        await createSiteAuditRun({
          projectId: project.id,
          actorId: null,
          domain,
          target: target.href,
          requestedPages: eligibility.requestedPages,
        });
        updates.lastSiteAuditAt = now;
      } catch (error) {
        if (!(isOperationAccessDeniedError(error) || error instanceof CapacityLimitError)) {
          errorCode ??= "site_audit_error";
        }
      }
    }
  }

  if (schedule && attempted) {
    await prisma.projectOverviewSchedule.update({
      where: { id: schedule.id },
      data: {
        ...updates,
        lastStatus: errorCode ? "failed" : "ok",
        lastErrorCode: errorCode,
      },
    });
  }

  if (!attempted) return { status: "skipped", reason: "not_due" };
  return errorCode ? { status: "failed", reason: errorCode } : { status: "succeeded" };
}
