import "server-only";

import { recordDomainVerifiedMilestone } from "@/lib/activity/account-milestone-extension";
import { writeAudit } from "@/lib/auth/audit";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ensureVerifiedDomainOverviewSnapshot } from "@/lib/operations/verified-domain-snapshot-extension";
import {
  hasGscCreatorProfilePrefix,
  parseGscProperty,
} from "@/lib/providers/analytics/gsc-property";
import { after } from "next/server";
import { domainVerificationEnabled } from "./feature";
import {
  domainApex,
  domainHost,
  hasRecentVerification,
  matchesSearchProperty,
  newVerificationToken,
} from "./model";

const NEXT_CHECK_MS = 24 * 60 * 60 * 1000;

/**
 * Automatically verifies the project's domain when a verified Google Search
 * Console property matching that domain or host is connected and saved.
 */
export async function syncSearchConsoleDomainVerification(
  tx: Prisma.TransactionClient,
  input: {
    projectId: string;
    actorId: string;
    propertyKey: string;
    permissionLevel?: string | null;
    now?: Date;
  },
): Promise<{ projectId: string; verified: boolean; ownerId: string | null; at: Date }> {
  const now = input.now ?? new Date();
  if (
    hasGscCreatorProfilePrefix(input.propertyKey) ||
    !tx.instanceSetting?.findUnique ||
    !tx.project?.findUnique ||
    !tx.projectDomainVerification?.upsert
  ) {
    return { projectId: input.projectId, verified: false, ownerId: null, at: now };
  }
  if (!(await domainVerificationEnabled(tx))) {
    return { projectId: input.projectId, verified: false, ownerId: null, at: now };
  }

  const project = await tx.project.findUnique({
    where: { id: input.projectId },
    select: { domain: true, publicId: true, ownerId: true },
  });
  if (!project?.domain) {
    return { projectId: input.projectId, verified: false, ownerId: null, at: now };
  }

  let apex: string;
  let host: string;
  try {
    apex = domainApex(project.domain);
    host = domainHost(project.domain);
  } catch {
    return { projectId: input.projectId, verified: false, ownerId: null, at: now };
  }

  if (
    !matchesSearchProperty(
      apex,
      {
        propertyKey: input.propertyKey,
        status: "active",
        permissionLevel: input.permissionLevel ?? null,
      },
      host,
    )
  ) {
    return { projectId: input.projectId, verified: false, ownerId: null, at: now };
  }

  const existing = tx.projectDomainVerification.findUnique
    ? await tx.projectDomainVerification.findUnique({
        where: { projectId_domain: { projectId: input.projectId, domain: apex } },
      })
    : null;
  const proofScope =
    parseGscProperty(input.propertyKey)?.kind === "domain" ? "domain" : `host:${host}`;
  const data = {
    method: "search_console",
    token: existing?.token ?? newVerificationToken(),
    issuedAt: existing?.issuedAt ?? now,
    verifiedAt: now,
    lastCheckedAt: now,
    lastCheckResult: "verified",
    proofScope,
    failures: 0,
    revokedAt: null,
    noticeSentAt: null,
    nextCheckAt: new Date(now.getTime() + NEXT_CHECK_MS),
  };

  await tx.projectDomainVerification.upsert({
    where: { projectId_domain: { projectId: input.projectId, domain: apex } },
    create: { ...data, projectId: input.projectId, domain: apex },
    update: { ...data, revision: { increment: 1 } },
  });

  const granted =
    !existing || !hasRecentVerification(existing, now) || existing.proofScope !== proofScope;
  if (granted) {
    await writeAudit(
      {
        actorId: input.actorId,
        projectId: input.projectId,
        action: "project.domain_verification.grant",
        targetType: "project",
        targetId: project.publicId,
        before: existing
          ? {
              domain: existing.domain,
              method: existing.method,
              proofScope: existing.proofScope,
              verifiedAt: existing.verifiedAt,
              revokedAt: existing.revokedAt,
              failures: existing.failures,
            }
          : null,
        after: {
          domain: apex,
          method: "search_console",
          proofScope,
          verifiedAt: now,
          revokedAt: null,
          failures: 0,
          source: "manual",
          apiKeyId: undefined,
        },
      },
      tx,
    );
  }

  return {
    projectId: input.projectId,
    verified: true,
    ownerId: granted ? project.ownerId : null,
    at: now,
  };
}

function scheduleSnapshot(task: () => Promise<unknown>): void {
  try {
    after(async () => {
      await task();
    });
  } catch {
    void task();
  }
}

export function notifySearchConsoleDomainVerified(syncResult: {
  projectId?: string;
  verified: boolean;
  ownerId: string | null;
  at: Date;
}): void {
  if (!syncResult.ownerId) return;
  recordDomainVerifiedMilestone({
    userId: syncResult.ownerId,
    method: "search_console",
    at: syncResult.at,
  });
  if (syncResult.projectId) {
    const projectId = syncResult.projectId;
    scheduleSnapshot(() =>
      ensureVerifiedDomainOverviewSnapshot({
        projectId,
        method: "search_console",
        now: syncResult.at,
      }).catch(() => undefined),
    );
  }
}

export async function activateSearchInsightsPropertyAndVerifyDomain(
  tx: Prisma.TransactionClient,
  input: {
    projectId: string;
    actorId: string;
    propertyKey: string;
    fallbackProperty?: string;
    permissionLevel?: string | null;
  },
) {
  if (input.propertyKey && tx.searchInsightsPropertyRegistry) {
    const now = new Date();
    await tx.searchInsightsPropertyRegistry.updateMany({
      data: { archivedAt: now, status: "archived" },
      where: { projectId: input.projectId, status: "active" },
    });
    await tx.searchInsightsPropertyRegistry.upsert({
      create: {
        projectId: input.projectId,
        propertyKey: input.propertyKey,
        permissionLevel: input.permissionLevel,
        status: "active",
      },
      update: {
        activatedAt: now,
        archivedAt: null,
        permissionLevel: input.permissionLevel,
        status: "active",
      },
      where: {
        projectId_propertyKey: { projectId: input.projectId, propertyKey: input.propertyKey },
      },
    });
  }
  return syncSearchConsoleDomainVerification(tx, {
    projectId: input.projectId,
    actorId: input.actorId,
    propertyKey: input.propertyKey || (input.fallbackProperty ?? ""),
    permissionLevel: input.permissionLevel,
  });
}
