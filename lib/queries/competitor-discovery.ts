import "server-only";

import { getCompetitorSuggestions } from "@/lib/competitors/suggestions";
import type { CompetitorDiscoveryEvidenceItem } from "@/lib/competitors/types";
import { prisma } from "@/lib/db/prisma";
import { domainOverviewProject, domainOverviewSource } from "@/lib/domain-overview/context";
import {
  domainOverviewCatalogScopes,
  domainOverviewTrackedScopes,
} from "@/lib/domain-overview/scope-options";
import { type Device, ProjectMarketStatus } from "@/lib/generated/prisma/client";
import type { ResearchScope } from "@/lib/research/scope";
import { requireReadableProject } from "./_auth";
import { getCompetitorSetSettings } from "./competitor-set-settings";

export type CompetitorDiscoveryContext = {
  catalogScopes: ResearchScope[];
  defaultScope: ResearchScope | null;
  providerAvailable: boolean;
  trackedScopes: ResearchScope[];
};

export type CompetitorDiscoveryData = {
  context: CompetitorDiscoveryContext;
  suggestionEvidence: CompetitorDiscoveryEvidenceItem[];
};

export async function getCompetitorDiscoveryData(
  projectRef: string,
  preferredLocationId?: string | null,
  preferredDevice?: Device | null,
): Promise<CompetitorDiscoveryData> {
  const { project } = await requireReadableProject(projectRef);
  const [markets, overviewProject, rawEvidence] = await Promise.all([
    prisma.projectMarket.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        locationId: true,
        location: {
          select: {
            countryCode: true,
            hl: true,
            languageLabel: true,
          },
        },
      },
      where: {
        projectId: project.id,
        status: { in: [ProjectMarketStatus.active, ProjectMarketStatus.paused] },
      },
    }),
    domainOverviewProject(project.id),
    getCompetitorSuggestions(project.id, {
      device: preferredDevice ?? undefined,
      locationId: preferredLocationId ?? undefined,
    }),
  ]);

  const trackedScopes = domainOverviewTrackedScopes(
    markets.map((market) => ({
      countryCode: market.location.countryCode,
      languageCode: market.location.hl,
      languageLabel: market.location.languageLabel,
    })),
  );
  const catalogScopes = domainOverviewCatalogScopes();
  const preferredMarket = preferredLocationId
    ? markets.find((item) => item.locationId === preferredLocationId)
    : undefined;
  const preferredScope = preferredMarket
    ? trackedScopes.find(
        (scope) =>
          scope.researchAvailable &&
          scope.countryCode === preferredMarket.location.countryCode.toUpperCase() &&
          scope.languageCode === preferredMarket.location.hl.toLowerCase(),
      )
    : undefined;
  const defaultScope =
    preferredScope ??
    trackedScopes.find((scope) => scope.researchAvailable) ??
    catalogScopes.find((scope) => scope.countryCode === "US") ??
    catalogScopes[0] ??
    null;
  const source = overviewProject ? domainOverviewSource(overviewProject) : null;

  const suggestionEvidence: CompetitorDiscoveryEvidenceItem[] = rawEvidence.map((item) => ({
    bestPosition: item.bestPosition,
    domain: item.domain,
    kind: item.kind ?? "other",
    nonBrandSeenOn: item.nonBrandSeenOn ?? 0,
    of: item.of,
    seenOn: item.seenOn,
  }));

  return {
    context: {
      catalogScopes,
      defaultScope,
      providerAvailable: Boolean(source?.provider.fetchOrganicCompetitors),
      trackedScopes,
    },
    suggestionEvidence,
  };
}

export async function getCompetitorSetForWorkspace(projectRef: string) {
  const { project } = await requireReadableProject(projectRef);
  return getCompetitorSetSettings(project.id);
}
