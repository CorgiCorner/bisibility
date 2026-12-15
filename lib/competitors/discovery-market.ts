import "server-only";
import { prisma } from "@/lib/db/prisma";
import { domainOverviewProject, domainOverviewSource } from "@/lib/domain-overview/context";
import { normalizeDomainOverviewResearchScope } from "@/lib/domain-overview/target";
import { normalizeDomain } from "@/lib/domains/normalize";
import { readProviderLookupCache } from "@/lib/provider-lookups/cache";
import { withProjectCachePolicy } from "@/lib/provider-lookups/project-cache-policy";
import type { OrganicCompetitorRow, OrganicCompetitorsResult } from "@/lib/providers/types";
import { labsCountryLocationCodes } from "@/lib/serp/generated/labs-market-language-catalog";
import type { SerpRankLocation } from "@/lib/serp/location";
import {
  researchCountryLocationCode,
  researchProviderLanguageCode,
  supportsResearchScope,
} from "@/lib/serp/research-capability";

export type CachedDiscoveryEntry = OrganicCompetitorsResult & { fetchedAt: string };

export type ResolvedDiscoveryMarket = {
  languageCode: string;
  location: SerpRankLocation;
  locationCode: number;
};

export function discoveryCacheKey(input: {
  languageCode: string;
  limit: number;
  locationCode: number;
  projectId: string;
  providerId: string;
  target: string;
}) {
  return `comp:v1:${input.projectId}:${input.providerId}:${input.target}:${input.locationCode}:${input.languageCode}:${input.limit}`;
}

export function applyTargetKeywordsOverlap(
  rows: readonly OrganicCompetitorRow[],
  targetKeywordsCount?: number | null,
): OrganicCompetitorRow[] {
  if (targetKeywordsCount === undefined) return [...rows];
  return rows.map((row) => {
    const denominator =
      targetKeywordsCount && targetKeywordsCount > 0 ? targetKeywordsCount : row.organicKeywords;
    const visibilityOverlapPct =
      denominator && denominator > 0
        ? Math.min(100, Math.round((row.intersections / denominator) * 1000) / 10)
        : null;
    return { ...row, visibilityOverlapPct };
  });
}

function countryCodesForLocationCode(locationCode: number): string[] {
  return Object.entries(labsCountryLocationCodes)
    .filter(([, code]) => code === locationCode)
    .map(([country]) => country);
}

export async function resolveDiscoveryMarket(options: {
  languageCode?: string;
  locationCode?: number;
  locationId?: string;
}): Promise<ResolvedDiscoveryMarket | null> {
  if (options.locationCode !== undefined) {
    let normalized: { languageCode: string; locationCode: number };
    try {
      normalized = normalizeDomainOverviewResearchScope({
        languageCode: options.languageCode ?? "en",
        locationCode: options.locationCode,
      });
    } catch {
      return null;
    }
    const matchingCountries = countryCodesForLocationCode(normalized.locationCode);
    const matchedCountry = matchingCountries.find((country) =>
      supportsResearchScope(country, normalized.languageCode),
    );
    if (!matchedCountry) {
      return null;
    }
    const languageCode = researchProviderLanguageCode(matchedCountry, normalized.languageCode);
    const isUs = normalized.locationCode === 2840;
    return {
      languageCode,
      location: {
        gl: isUs ? "us" : matchedCountry.toLowerCase(),
        hl: languageCode,
        primaryGeoCode: normalized.locationCode,
        primaryGeoName: isUs ? "United States" : "",
        secondaryGeoName: isUs ? "United States" : "",
      },
      locationCode: normalized.locationCode,
    };
  }
  if (options.locationId) {
    if (typeof prisma.location?.findUnique !== "function") return null;
    const loc = await prisma.location.findUnique({
      select: {
        cityName: true,
        countryCode: true,
        gl: true,
        hl: true,
        kind: true,
        primaryGeoCode: true,
        primaryGeoName: true,
        regionCode: true,
        secondaryGeoName: true,
      },
      where: { id: options.locationId },
    });
    if (!loc) return null;
    const locationCode = researchCountryLocationCode(loc.countryCode);
    const rawLanguageCode = (options.languageCode ?? loc.hl ?? "en").trim().toLowerCase() || "en";
    if (!locationCode || !supportsResearchScope(loc.countryCode, rawLanguageCode)) {
      return null;
    }
    const languageCode = researchProviderLanguageCode(loc.countryCode, rawLanguageCode);
    return {
      languageCode,
      location: {
        gl: loc.gl || loc.countryCode.toLowerCase(),
        hl: languageCode,
        primaryGeoCode: locationCode,
        primaryGeoName: loc.primaryGeoName || loc.countryCode,
        secondaryGeoName: loc.secondaryGeoName || loc.cityName || loc.countryCode,
      },
      locationCode,
    };
  }
  const languageCode = (options.languageCode ?? "en").trim().toLowerCase() || "en";
  if (!supportsResearchScope("US", languageCode)) return null;
  return {
    languageCode,
    location: {
      gl: "us",
      hl: languageCode,
      primaryGeoCode: 2840,
      primaryGeoName: "United States",
      secondaryGeoName: "United States",
    },
    locationCode: 2840,
  };
}

export async function readCachedOrganicCompetitors(input: {
  languageCode?: string;
  limit?: number;
  locationCode?: number;
  locationId?: string;
  projectId: string;
  target: string;
  targetKeywordsCount?: number;
}): Promise<{
  fetchedAt: string;
  languageCode: string;
  locationCode: number;
  rows: OrganicCompetitorRow[];
} | null> {
  if (
    typeof prisma.providerLookupCache?.findUnique !== "function" ||
    typeof prisma.project?.findFirst !== "function"
  ) {
    return null;
  }
  const target = normalizeDomain(input.target);
  if (!target) return null;
  const project = await domainOverviewProject(input.projectId);
  const source = project ? domainOverviewSource(project) : null;
  if (!project || !source?.provider.fetchOrganicCompetitors) return null;
  const market = await resolveDiscoveryMarket(input);
  if (!market) return null;
  const limit = Math.max(1, Math.min(100, Math.trunc(input.limit ?? 25)));
  const key = discoveryCacheKey({
    languageCode: market.languageCode,
    limit,
    locationCode: market.locationCode,
    projectId: project.id,
    providerId: source.provider.id,
    target,
  });
  const cached = await withProjectCachePolicy(project.lookupCacheTtlSeconds, () =>
    readProviderLookupCache<CachedDiscoveryEntry>(key),
  );
  if (!cached) return null;
  return {
    fetchedAt: cached.fetchedAt,
    languageCode: market.languageCode,
    locationCode: market.locationCode,
    rows: applyTargetKeywordsOverlap(cached.rows, input.targetKeywordsCount),
  };
}
