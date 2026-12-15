import { moduleSupport } from "@/lib/providers/module-support";
import "server-only";

import { canProjectAction } from "@/lib/auth/capabilities";
import { backlinksPaymentHistory } from "@/lib/backlinks/payment-history";
import { snapshotProvider } from "@/lib/backlinks/stored";
import { prisma } from "@/lib/db/prisma";
import { normalizeDomain } from "@/lib/domains/normalize";
import { effectiveProjectLookupTtl } from "@/lib/provider-lookups/effective-lookup-ttl";
import { getSerpProvider, serpProviderCapabilities } from "@/lib/providers/registry";
import { providerChainOrderBy } from "@/lib/rank-check/provider-chain-order";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { requireReadableProject } from "./_auth";
import { getProjectCostContext } from "./cost-calculator";

function recentResultLimit(fetchedRowCount: number) {
  if (fetchedRowCount >= 1000) return 1000 as const;
  if (fetchedRowCount >= 500) return 500 as const;
  if (fetchedRowCount >= 300) return 300 as const;
  return 100 as const;
}

export async function getBacklinksPageContext(projectId: string) {
  const { actor, project } = await requireReadableProject(projectId);
  const role = actor.memberships?.find((m) => m.projectId === project.id)?.role;
  const [recentSnapshots, costContext, providerConnections, settings, competitors] =
    await Promise.all([
      prisma.backlinkSnapshot.findMany({
        orderBy: { fetchedAt: "desc" },
        select: {
          expiresAt: true,
          fetchedAt: true,
          fetchedRowCount: true,
          includeSubdomains: true,
          summary: true,
          target: true,
          targetScope: true,
        },
        take: 50,
        where: { projectId: project.id },
      }),
      getProjectCostContext(project.publicId),
      prisma.providerConnection.findMany({
        orderBy: providerChainOrderBy(),
        select: { provider: true, status: true },
        where: { enabled: true, kind: "serp", projectId: project.id },
      }),
      prisma.project.findUniqueOrThrow({
        select: { lookupCacheTtlSeconds: true },
        where: { id: project.id },
      }),
      prisma.competitor.findMany({
        orderBy: [{ label: "asc" }, { domain: "asc" }],
        select: { domain: true },
        where: { projectId: project.id },
      }),
    ]);
  const capableConnections = providerConnections.filter((connection) => {
    if (!serpProviderCapabilities(connection.provider)?.backlinks) return false;
    const provider = getSerpProvider(connection.provider);
    return Boolean(
      provider.fetchBacklinksSummary &&
        provider.fetchBacklinksHistory &&
        provider.fetchBacklinksRows,
    );
  });
  const providers = [
    ...new Set(
      capableConnections
        .filter((connection) => connection.status === "connected")
        .map((connection) => connection.provider),
    ),
  ].map((id) => ({ label: getSerpProvider(id).label, value: id }));
  const cacheTtlSeconds = effectiveProjectLookupTtl(settings.lookupCacheTtlSeconds, "backlinks");
  const seen = new Set<string>();
  const recentTargets = recentSnapshots
    .flatMap((snapshot) => {
      const provider = snapshotProvider(snapshot.summary);
      const { originalPayment } = backlinksPaymentHistory(snapshot.summary);
      const key = JSON.stringify([
        snapshot.target,
        snapshot.targetScope,
        snapshot.includeSubdomains,
        provider,
      ]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          ...(originalPayment ? { originalPayment } : {}),
          cachedUntil: new Date(
            Math.min(
              snapshot.expiresAt.getTime(),
              snapshot.fetchedAt.getTime() + cacheTtlSeconds * 1000,
            ),
          ).toISOString(),
          fetchedAt: snapshot.fetchedAt.toISOString(),
          includeSubdomains: snapshot.includeSubdomains,
          provider,
          resultLimit: recentResultLimit(snapshot.fetchedRowCount),
          target: snapshot.target,
          targetScope: snapshot.targetScope === "page" ? ("page" as const) : ("site" as const),
        },
      ];
    })
    .slice(0, 5);
  const providerStatus: "connected" | "needs_reauth" | "no_provider" = capableConnections.some(
    (connection) => connection.status === "connected",
  )
    ? "connected"
    : capableConnections.some((connection) => connection.status === "needs_reauth")
      ? "needs_reauth"
      : "no_provider";

  return {
    ...moduleSupport("backlinks"),
    cacheTtlSeconds,
    canTrackCompetitor: Boolean(role && canProjectAction(role, "create", "competitor")),
    competitorDomains: [
      ...new Set(competitors.flatMap((competitor) => normalizeDomain(competitor.domain) ?? [])),
    ],
    costContext,
    defaultTarget: trackedProjectDomain(project.domain) ?? "",
    providerStatus,
    providers,
    recentTargets,
  };
}
