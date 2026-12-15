import { competitorDomainInitials } from "@/lib/competitors/competitor-market-model";
import { COMPETITOR_ENGINE, competitorMarketKey } from "@/lib/competitors/scope-model";
import type {
  CompetitorMarketOption,
  ManagedCompetitor,
  SuggestedCompetitor,
} from "@/lib/competitors/types";
import { normalizeCompetitorDomain } from "@/lib/competitors/types";
import { isPublicIdOfType } from "@/lib/db/public-id";
import { domainMatches } from "@/lib/domains/normalize";
import type { OrganicDomainRank } from "@/lib/rank-check/organic-ranks";
import { storedOrganicDomainRanks } from "@/lib/rank-check/organic-ranks";

export type ManagedRow = {
  aliases?: string[];
  domain: string;
  excludedNames?: string[];
  label: string | null;
  publicId: string | null;
  source?: "manual" | "suggested";
};
export type LatestRank = { checkedAt?: Date; organicRanks: unknown; position: number | null };
export type QueryKeywordSummary = {
  device: "desktop" | "mobile";
  id: string;
  locationId: string;
  locationRef: {
    canonicalKey: string;
    cityName: string | null;
    countryCode: string;
    displayName: string;
    hl: string;
    kind: "country" | "region" | "city";
    languageLabel: string;
    regionCode: string | null;
  };
  rankChecks: LatestRank[];
};
export type MarketSummary = CompetitorMarketOption & { observations: OrganicDomainRank[][] };

export function managedCompetitor(row: ManagedRow): ManagedCompetitor {
  const domain = normalizeCompetitorDomain(row.domain) ?? row.domain;
  if (!row.publicId || !isPublicIdOfType(row.publicId, "cmp")) {
    throw new Error("Competitor public ID is not available.");
  }
  return {
    aliases: row.aliases ?? [],
    domain,
    excludedNames: row.excludedNames ?? [],
    id: row.publicId,
    initials: competitorDomainInitials(domain),
    label: row.label ?? domain,
    source: row.source ?? "manual",
  };
}

export function summarizeCompetitorMarkets(keywords: QueryKeywordSummary[]) {
  const summaries = new Map<string, MarketSummary>();
  for (const keyword of keywords) {
    const key = competitorMarketKey({
      device: keyword.device,
      engine: COMPETITOR_ENGINE,
      locationId: keyword.locationId,
    });
    const existing =
      summaries.get(key) ??
      ({
        canonicalKey: keyword.locationRef.canonicalKey,
        checkedKeywordCount: 0,
        cityName: keyword.locationRef.cityName,
        countryCode: keyword.locationRef.countryCode,
        device: keyword.device,
        engine: COMPETITOR_ENGINE,
        hl: keyword.locationRef.hl,
        key,
        keywordCount: 0,
        languageLabel: keyword.locationRef.languageLabel,
        location: keyword.locationRef.displayName,
        locationId: keyword.locationId,
        locationKind: keyword.locationRef.kind,
        observations: [],
        regionName: keyword.locationRef.regionCode,
      } satisfies MarketSummary);
    existing.keywordCount += 1;
    const ranks = storedOrganicDomainRanks(keyword.rankChecks[0]?.organicRanks);
    if (keyword.rankChecks.length > 0) existing.checkedKeywordCount += 1;
    if (ranks) existing.observations.push(ranks);
    summaries.set(key, existing);
  }
  return [...summaries.values()].sort(
    (a, b) =>
      b.checkedKeywordCount - a.checkedKeywordCount ||
      b.keywordCount - a.keywordCount ||
      a.location.localeCompare(b.location) ||
      a.device.localeCompare(b.device),
  );
}

export function competitorSuggestions(
  summaries: MarketSummary[],
  legacyRows: Array<{ ranks: OrganicDomainRank[] }>,
  ownDomain: string,
  managed: ManagedCompetitor[],
  dismissedDomains: ReadonlySet<string> = new Set(),
) {
  const counts = new Map<string, number>();
  for (const ranks of [
    ...summaries.flatMap((summary) => summary.observations),
    ...legacyRows.map((row) => row.ranks),
  ]) {
    for (const rank of ranks) counts.set(rank.domain, (counts.get(rank.domain) ?? 0) + 1);
  }
  const managedDomains = new Set(managed.map((item) => item.domain));
  const dismissedList = [...dismissedDomains];
  const suggestions: SuggestedCompetitor[] = [];
  for (const [domain, overlap] of counts) {
    if (
      domain !== ownDomain &&
      !managedDomains.has(domain) &&
      !dismissedList.some((dismissed) => domainMatches(domain, dismissed)) &&
      overlap > 0
    ) {
      suggestions.push({ domain, initials: competitorDomainInitials(domain), overlap });
    }
  }
  return suggestions
    .sort((a, b) => b.overlap - a.overlap || a.domain.localeCompare(b.domain))
    .slice(0, 5);
}
