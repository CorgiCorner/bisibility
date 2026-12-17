import "server-only";

import {
  competitorAppliesToMarket,
  type TrackedCompetitor,
} from "@/lib/competitors/serp-comparison";
import { prisma } from "@/lib/db/prisma";
import { normalizeDomain } from "@/lib/domains/normalize";
import { requireReadableProject } from "./_auth";

// Internal project IDs only; public entry points authorize before loading policies.
export function loadCompetitorPolicies(
  projectId: string,
  db: Pick<typeof prisma, "competitor"> = prisma,
) {
  return db.competitor.findMany({
    orderBy: [{ label: "asc" }, { domain: "asc" }],
    select: {
      aliases: true,
      domain: true,
      excludedNames: true,
      label: true,
      publicId: true,
      scopePolicy: true,
      source: true,
      marketOverrides: {
        select: { mode: true, projectMarket: { select: { locationId: true } } },
        where: { projectMarket: { projectId, status: { not: "removed" } } },
      },
    },
    where: { projectId },
  });
}

export async function getKeywordCompetitors(
  projectRef: string,
  keywordRef: string,
): Promise<TrackedCompetitor[]> {
  const { project } = await requireReadableProject(projectRef);
  const [keyword, competitors] = await Promise.all([
    prisma.keyword.findFirst({
      where: { projectId: project.id, publicId: keywordRef },
      select: { locationId: true },
    }),
    loadCompetitorPolicies(project.id),
  ]);
  if (!keyword) return [];
  return competitors
    .filter((competitor) => competitorAppliesToMarket(competitor, keyword.locationId))
    .map(({ domain, label, publicId }) => ({ domain, label, publicId }));
}

export async function getProjectTrackedCompetitorDomains(projectRef: string): Promise<string[]> {
  const { project } = await requireReadableProject(projectRef);
  const rows = await prisma.competitor.findMany({
    select: { domain: true },
    where: { projectId: project.id },
  });
  return [...new Set(rows.flatMap((row) => normalizeDomain(row.domain) ?? []))];
}
