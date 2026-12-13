import "server-only";

import { prisma } from "@/lib/db/prisma";
import { deploymentMode } from "@/lib/deployment/deployment";
import type { Role } from "@/lib/generated/prisma/client";
import { resolveOwnersPaidCoverage } from "@/lib/operations/access-extension";
import { readStoredGscProperty } from "@/lib/providers/analytics/gsc-credentials";
import type { ProjectRef } from "@/lib/routing/app-path";
import { cache } from "react";
import {
  computeDomainVerified,
  parseBacklinkSummary,
  parseDomainOverviewSummary,
  parseSiteAuditSummary,
  summarizeGscRows,
  summarizeTrackedKeywords,
  type TrackedKeywordsBucketSummary,
} from "./projects-overview-helpers";
import { listWorkspaces } from "./workspaces";

export type ProjectOverviewTrackedSummary = TrackedKeywordsBucketSummary;

export type ProjectOverviewItem = {
  publicId: ProjectRef;
  name: string;
  domain: string;
  createdAt: string;
  role: Role;
  domainVerified: boolean;
  frozen: boolean;
  isDefault: boolean;
  isSample: boolean;
  hasAnyData: boolean;
  siteAudit: ReturnType<typeof parseSiteAuditSummary>;
  domainRating: number | null;
  drSeries: number[];
  backlinks: ReturnType<typeof parseBacklinkSummary>;
  domainOverview: ReturnType<typeof parseDomainOverviewSummary>;
  tracked: ProjectOverviewTrackedSummary;
  gsc: ReturnType<typeof summarizeGscRows>;
};

const perRequestCache: typeof cache = typeof cache === "function" ? cache : (fn) => fn;

type ListedWorkspace = Awaited<ReturnType<typeof listWorkspaces>>[number];

async function loadOverviewGsc(projectIds: string[], since: Date) {
  // REST/MCP can replace a connection before the Search Console registry is reconciled.
  const connections = await prisma.providerConnection.findMany({
    where: { projectId: { in: projectIds }, provider: "gsc" },
    select: { projectId: true, credentialsEncrypted: true, status: true },
  });
  const properties = connections.flatMap(({ projectId, credentialsEncrypted }) => {
    const property = readStoredGscProperty(credentialsEncrypted);
    return property ? [{ projectId, property: property.value }] : [];
  });
  const daily = properties.length
    ? await prisma.searchAnalyticsDaily.findMany({
        where: { OR: properties, date: { gte: since }, searchType: "web" },
        orderBy: { date: "asc" },
        select: { projectId: true, date: true, clicks: true, impressions: true, position: true },
      })
    : [];
  const connected = new Set(
    connections.filter(({ status }) => status === "connected").map(({ projectId }) => projectId),
  );
  return { connected, daily };
}

async function hydrateProjectsOverview(
  workspaces: ListedWorkspace[],
  now: Date,
): Promise<ProjectOverviewItem[]> {
  if (workspaces.length === 0) return [];
  const isCloud = deploymentMode() === "cloud";
  const projects = await prisma.project.findMany({
    where: { publicId: { in: workspaces.map((w) => w.publicId) } },
    select: { id: true, ownerId: true, publicId: true, createdAt: true },
  });
  const idByPublic = new Map(projects.map((p) => [p.publicId, p.id]));
  const ownerByPublic = new Map(projects.map((p) => [p.publicId, p.ownerId]));
  const createdByPublic = new Map(projects.map((p) => [p.publicId, p.createdAt]));
  const projectIds = projects.map((p) => p.id);
  const gscSince = new Date(now.getTime() - 56 * 86_400_000);
  const gscCurrentCutoff = new Date(now.getTime() - 28 * 86_400_000);

  const [
    verifications,
    keywords,
    overviews,
    backlinks,
    drChecks,
    audits,
    { daily: gscDaily, connected: gscSet },
    ownConns,
    metricPoints,
    paidOwnerIds,
  ] = await Promise.all([
    prisma.projectDomainVerification.findMany({
      where: { projectId: { in: projectIds } },
      select: {
        projectId: true,
        domain: true,
        verifiedAt: true,
        revokedAt: true,
        proofScope: true,
      },
    }),
    prisma.keyword.findMany({
      where: { projectId: { in: projectIds }, archivedAt: null },
      select: {
        projectId: true,
        rankChecks: {
          where: { status: "completed" },
          orderBy: { checkedAt: "desc" },
          take: 2,
          select: { position: true, checkedAt: true },
        },
      },
    }),
    prisma.domainOverviewSnapshot.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: { fetchedAt: "desc" },
      select: { projectId: true, overview: true, previousOverview: true, history: true },
    }),
    prisma.backlinkSnapshot.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: { fetchedAt: "desc" },
      select: { projectId: true, summary: true, history: true },
    }),
    prisma.domainRatingCheck.findMany({
      where: { projectId: { in: projectIds }, rating: { not: null } },
      orderBy: { day: "desc" },
      select: { projectId: true, rating: true },
    }),
    prisma.agentReport.findMany({
      where: { projectId: { in: projectIds }, kind: "site_audit" },
      orderBy: { createdAt: "desc" },
      select: { projectId: true, body: true },
    }),
    loadOverviewGsc(projectIds, gscSince),
    prisma.providerConnection.findMany({
      where: {
        projectId: { in: projectIds },
        status: "connected",
        credentialSource: "own",
        provider: { not: "gsc" },
      },
      select: { projectId: true },
    }),
    prisma.projectOverviewMetricPoint?.findMany
      ? prisma.projectOverviewMetricPoint.findMany({
          where: { projectId: { in: projectIds } },
          orderBy: { capturedAt: "asc" },
          select: {
            projectId: true,
            source: true,
            organicTraffic: true,
            organicKeywords: true,
            referringDomains: true,
          },
        })
      : Promise.resolve([]),
    isCloud
      ? resolveOwnersPaidCoverage(
          projects.map((p) => p.ownerId),
          now,
        )
      : Promise.resolve(new Set<string>()),
  ]);

  const ownKeySet = new Set(ownConns.map((c) => c.projectId));

  return workspaces.map((ws) => {
    const pid = idByPublic.get(ws.publicId) ?? "";
    const ownerId = ownerByPublic.get(ws.publicId) ?? "";
    const domainVerified = computeDomainVerified(
      ws.domain,
      verifications.filter((v) => v.projectId === pid),
      now,
    );
    const tracked = summarizeTrackedKeywords(keywords.filter((k) => k.projectId === pid));
    const latestAudit = audits.find((a) => a.projectId === pid);
    const siteAudit = latestAudit ? parseSiteAuditSummary(latestAudit.body) : null;
    const drSeries = drChecks
      .filter((d) => d.projectId === pid && typeof d.rating === "number")
      .slice(0, 12)
      .reverse()
      .map((d) => Math.round(d.rating ?? 0));
    const projectPoints = metricPoints.filter((m) => m.projectId === pid);
    const backlinkSeries = projectPoints
      .filter((m) => m.source === "backlinks" && typeof m.referringDomains === "number")
      .map((m) => m.referringDomains as number);
    const backlinkSummary = parseBacklinkSummary(
      backlinks.find((b) => b.projectId === pid),
      backlinkSeries,
    );
    const domainOverview = parseDomainOverviewSummary(
      overviews.find((o) => o.projectId === pid),
      projectPoints.filter((m) => m.source === "domain_overview"),
    );
    const gsc = summarizeGscRows(
      gscDaily.filter((g) => g.projectId === pid),
      gscSet.has(pid),
      gscCurrentCutoff,
    );
    const domainRating =
      drSeries.length > 0
        ? drSeries[drSeries.length - 1]
        : backlinkSummary
          ? Math.round(backlinkSummary.domainRank)
          : null;
    const hasAnyData = Boolean(
      siteAudit ||
        domainRating !== null ||
        backlinkSummary ||
        domainOverview ||
        tracked.checked > 0 ||
        gsc.clicks !== null,
    );

    const frozen =
      isCloud &&
      !ws.isSample &&
      !domainVerified &&
      !ownKeySet.has(pid) &&
      !paidOwnerIds.has(ownerId);

    return {
      publicId: ws.publicId,
      name: ws.name,
      domain: ws.domain,
      createdAt: (createdByPublic.get(ws.publicId) ?? now).toISOString(),
      role: ws.role,
      domainVerified,
      frozen,
      isDefault: ws.isDefault,
      isSample: ws.isSample,
      hasAnyData,
      siteAudit,
      domainRating,
      drSeries,
      backlinks: backlinkSummary,
      domainOverview,
      tracked,
      gsc,
    };
  });
}

export const listProjectsOverview = perRequestCache(async (): Promise<ProjectOverviewItem[]> => {
  const workspaces = await listWorkspaces();
  return hydrateProjectsOverview(workspaces, new Date());
});

export const getProjectOverviewSnapshot = perRequestCache(
  async (projectRef: ProjectRef): Promise<ProjectOverviewItem | null> => {
    const workspaces = await listWorkspaces();
    const target = workspaces.find((ws) => ws.publicId === projectRef);
    if (!target) return null;
    const items = await hydrateProjectsOverview([target], new Date());
    return items[0] ?? null;
  },
);
