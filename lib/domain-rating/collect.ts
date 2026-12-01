import { storeProviderResponse } from "@/lib/provider-responses/store";
import "server-only";

import { queueRequestUsageEvent } from "@/lib/analytics/request-usage-delivery";
import { prisma } from "@/lib/db/prisma";
import { normalizeDomain } from "@/lib/domains/normalize";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { recordProviderConnectionUse } from "@/lib/providers/connection-usage";
import { consumeProviderLimit } from "@/lib/providers/rate-limit";
import { syncPauseSelection } from "@/lib/schedules/sync-pauses";
import { resolveDomainRatingCredentials } from "./credentials";
import { DOMAIN_RATING_VERSION, DomainRatingError, fetchDomainRating } from "./provider";

export function collectDomainRating(projectId: string, now = new Date()) {
  return collect(projectId, now, false);
}

export function collectInitialDomainRating(
  projectId: string,
  now = new Date(),
  actorId?: string | null,
  trigger: "manual" | "api" = "manual",
) {
  return collect(projectId, now, true, actorId, trigger);
}

async function collect(
  projectId: string,
  now: Date,
  initial: boolean,
  actorId?: string | null,
  trigger: "manual" | "scheduled" | "api" = "scheduled",
) {
  // Always selected so the result type is exact; only scheduled runs honour the pause, because
  // the initial check is the explicit collection a user or API caller asked for.
  const syncPauses = syncPauseSelection("domain_rating");
  const paused = (row: { syncPauses: readonly unknown[] }) => !initial && row.syncPauses.length > 0;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      domain: true,
      ownerId: true,
      isSample: true,
      writeMode: true,
      syncPauses,
      owner: { select: { deactivatedAt: true } },
    },
  });
  const domain = project?.domain ? normalizeDomain(project.domain) : null;
  if (
    !project ||
    !domain ||
    project.isSample ||
    project.owner?.deactivatedAt ||
    project.writeMode !== "active" ||
    paused(project)
  )
    return "disabled";
  if (
    initial &&
    (await prisma.domainRatingCheck.findFirst({
      where: { projectId, domain },
      select: { id: true },
    }))
  )
    return "already_checked";
  const day = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const where = { projectId_domain_day: { projectId, domain, day } };
  if (await prisma.domainRatingCheck.findUnique({ where })) return "already_checked";
  const credentials = await resolveDomainRatingCredentials(projectId, now);
  if (!credentials) return "unavailable";
  // Unique daily claims survive worker restarts; an ambiguous request is never replayed.
  const claimed = await prisma.domainRatingCheck.createMany({
    data: [{ projectId, domain, day, version: DOMAIN_RATING_VERSION, source: credentials.source }],
    skipDuplicates: true,
  });
  if (!claimed.count) return "already_checked";
  // Recheck intent after claiming, so a queued job cannot override a pause or domain change.
  const current = await prisma.project.findUnique({
    where: { id: projectId },
    select: { domain: true, isSample: true, writeMode: true, syncPauses },
  });
  if (
    !current ||
    paused(current) ||
    current.isSample ||
    current.writeMode !== "active" ||
    normalizeDomain(current.domain ?? "") !== domain
  ) {
    await prisma.domainRatingCheck.delete({ where });
    return "disabled";
  }
  try {
    await assertRequestAccess(projectId);
  } catch (error) {
    await prisma.domainRatingCheck.delete({ where });
    if (!initial && isOperationAccessDeniedError(error) && error.reason === "activation_required")
      return error.reason;
    throw error;
  }
  const active = await resolveDomainRatingCredentials(projectId, new Date());
  if (!active) {
    await prisma.domainRatingCheck.delete({ where });
    return "unavailable";
  }
  const gate = await consumeProviderLimit("ahrefs", { apiKey: active.key }, { projectId });
  if (!gate.success) {
    await prisma.domainRatingCheck.delete({ where });
    return "rate_limited";
  }
  let rating: number;
  try {
    rating = await fetchDomainRating(domain, active.key, (status, body, url) =>
      storeProviderResponse(
        { projectId, provider: "ahrefs", feature: "domain_rating" },
        { status, body, url },
      ),
    );
    if (actorId ?? project.ownerId)
      queueRequestUsageEvent({
        operationKey: `domain-rating/${projectId}/${day.toISOString()}`,
        userId: (actorId ?? project.ownerId) as string,
        timestamp: now,
        properties: { provider: "ahrefs", feature: "domain_rating", trigger },
      });
  } catch (error) {
    const code = error instanceof DomainRatingError ? error.code : "unavailable";
    await prisma.domainRatingCheck.update({
      where,
      data: { error: code, source: active.source, completedAt: new Date() },
    });
    return "failed";
  }
  await prisma.domainRatingCheck.update({
    where,
    data: { rating, source: active.source, completedAt: new Date() },
  });
  if (active.connectionId) await recordProviderConnectionUse(prisma, active.connectionId, now);
  return "succeeded";
}
