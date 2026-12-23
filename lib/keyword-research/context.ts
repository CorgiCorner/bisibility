import "server-only";

import { requireApiPublicId } from "@/lib/api/public-id";
import { prisma } from "@/lib/db/prisma";
import { getSerpProvider } from "@/lib/providers/registry";
import type { SerpProvider } from "@/lib/providers/types";
import { providerChainOrderBy, providerChainWhere } from "@/lib/rank-check/provider-chain-order";
import { normalizeCanonicalLocationKey, serpRankLocation } from "@/lib/serp/location";
import { resolveKeywordLocation } from "@/lib/serp/location-service";
import { keywordResearchDefault } from "./default-scope";

export { normalizeResearchKeyword } from "./request-key";

import type { KeywordResearchConnection, KeywordResearchMode } from "./types";

export async function keywordResearchProject(projectId: string) {
  return prisma.project.findFirst({
    select: {
      defaults: { include: { locationRef: true } },
      domain: true,
      id: true,
      ownerId: true,
      lookupCacheTtlSeconds: true,
      keywords: { select: { device: true, location: true, locationRef: true, text: true } },
      savedKeywords: {
        select: { countryCode: true, languageCode: true, location: true, normalizedText: true },
      },
      providerConnections: {
        orderBy: providerChainOrderBy(),
        select: {
          credentialsEncrypted: true,
          credentialSource: true,
          updatedAt: true,
          id: true,
          provider: true,
          publicId: true,
        },
        where: providerChainWhere("serp"),
      },
      publicId: true,
    },
    where: { OR: [{ id: projectId }, { publicId: projectId }] },
  });
}

export async function keywordResearchPageProject(projectId: string) {
  return prisma.project.findFirst({
    select: {
      defaults: { include: { locationRef: true } },
      id: true,
      providerConnections: {
        orderBy: providerChainOrderBy(),
        select: {
          credentialsEncrypted: true,
          credentialSource: true,
          updatedAt: true,
          id: true,
          provider: true,
          publicId: true,
        },
        where: providerChainWhere("serp"),
      },
      publicId: true,
    },
    where: { OR: [{ id: projectId }, { publicId: projectId }] },
  });
}

export type KeywordResearchProject = NonNullable<
  Awaited<ReturnType<typeof keywordResearchProject>>
>;
export type KeywordResearchPageProject = NonNullable<
  Awaited<ReturnType<typeof keywordResearchPageProject>>
>;

export function hasResearchCapabilities(provider: SerpProvider, mode?: KeywordResearchMode) {
  const methods = {
    related: provider.fetchRelatedKeywords,
    suggestions: provider.fetchKeywordSuggestions,
    ideas: provider.fetchKeywordIdeas,
  };
  return mode === "auto"
    ? Object.values(methods).every((method) => typeof method === "function")
    : mode
      ? typeof methods[mode] === "function"
      : Object.values(methods).some((method) => typeof method === "function");
}

export function eligibleResearchConnections(
  project: Pick<KeywordResearchProject, "providerConnections">,
  capability: "metrics" | "research" | "weak-spots",
  mode?: KeywordResearchMode,
) {
  return project.providerConnections.flatMap((connection) => {
    const provider = getSerpProvider(connection.provider);
    const eligible =
      capability === "metrics"
        ? typeof provider.fetchKeywordMetrics === "function"
        : capability === "weak-spots"
          ? typeof provider.fetchOrganicTop === "function" &&
            typeof provider.fetchDomainRanks === "function"
          : hasResearchCapabilities(provider, mode);
    return eligible ? [{ connection, provider }] : [];
  });
}

export function connectionResources(
  eligible: ReturnType<typeof eligibleResearchConnections>,
): KeywordResearchConnection[] {
  return eligible.map(({ connection, provider }) => ({
    id: requireApiPublicId(connection.publicId ?? "", "conn"),
    label: provider.label,
    provider: provider.id,
  }));
}

export async function researchLocation(project: KeywordResearchProject, overrideKey?: string) {
  const defaultResearch = overrideKey === undefined ? await keywordResearchDefault(project) : null;
  const locationKey = overrideKey ?? defaultResearch?.locationKey ?? "US";
  const normalized = normalizeCanonicalLocationKey(locationKey);
  const persisted =
    overrideKey === undefined
      ? (project.defaults?.locationRef ??
        project.keywords.find((keyword) => keyword.locationRef?.canonicalKey === locationKey)
          ?.locationRef)
      : project.keywords.find((keyword) => keyword.locationRef?.canonicalKey === overrideKey)
          ?.locationRef;
  if (persisted) return { key: persisted.canonicalKey, value: serpRankLocation(persisted) };
  const resolved = await resolveKeywordLocation({
    projectId: project.id,
    selection: normalized.selector.cityName
      ? { canonicalKey: normalized.canonicalKey, kind: "city" }
      : {
          countryCode: normalized.selector.countryCode,
          kind: "country",
          languageCode: normalized.selector.languageCode,
        },
  });
  return { key: resolved.location.canonicalKey, value: serpRankLocation(resolved.location) };
}
