import "server-only";
import { backlinksCacheKey } from "@/lib/backlinks/cache";
import { prisma } from "@/lib/db/prisma";
import { domainOverviewCacheKey } from "@/lib/domain-overview/cache";
import { anyProviderLookupLocked, isProviderLookupLocked } from "@/lib/provider-lookups/cache";
import { instanceLookupTtl, unpackProjectCache } from "@/lib/provider-lookups/project-cache-policy";
import { identifyProjectCacheKey, sharedPromptResearchKey } from "./key";
import type { DataCacheEntry, DataCachePage } from "./schema";

function assertValidProjectId(projectId: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(projectId)) throw new Error("Invalid project cache scope.");
}

export async function listLookupDataCache(
  projectId: string,
  cursor: string,
  ttlSeconds: number | null,
  providers: Record<string, string> = {},
): Promise<DataCachePage> {
  assertValidProjectId(projectId);
  const now = new Date();
  const nowMs = now.getTime();
  try {
    const rows = await prisma.providerLookupCache.findMany({
      where: {
        projectId,
        expiresAt: { gt: now },
        // Domain ranks are never listed, and thousands of them would fill whole pages with nothing.
        OR: [{ module: null }, { module: { not: "domain_ranks" } }],
        ...(cursor !== "0" ? { id: { gt: cursor } } : {}),
      },
      select: { id: true, key: true, value: true, storedAt: true, expiresAt: true },
      orderBy: { id: "asc" },
      take: 26,
    });
    const hasMore = rows.length > 25;
    const pageRows = rows.slice(0, 25);
    const nextCursor = hasMore ? (pageRows.at(-1)?.id ?? "0") : "0";
    const sharedKeys = pageRows
      .map((row) => sharedPromptResearchKey(row.key))
      .filter((key): key is string => Boolean(key));
    const sharedExpiry = new Map<string, number>();
    if (sharedKeys.length) {
      const sharedRows = await prisma.providerLookupCache.findMany({
        where: { key: { in: [...new Set(sharedKeys)] }, expiresAt: { gt: now } },
        select: { key: true, expiresAt: true },
      });
      for (const sharedRow of sharedRows) {
        sharedExpiry.set(sharedRow.key, sharedRow.expiresAt.getTime());
      }
    }
    const entries: DataCacheEntry[] = [];
    for (const row of pageRows) {
      const info = identifyProjectCacheKey(row.key, projectId);
      if (
        !info ||
        info.module === "backlinks" ||
        (info.module === "domain_overview" && !row.key.startsWith("comp:v1:"))
      ) {
        continue;
      }
      const sharedKey = sharedPromptResearchKey(row.key);
      const sourceExpiresAtMs = sharedKey ? sharedExpiry.get(sharedKey) : row.expiresAt.getTime();
      if (!sourceExpiresAtMs || sourceExpiresAtMs <= nowMs) continue;
      const unpacked = unpackProjectCache(row.value);
      const value =
        unpacked.value && typeof unpacked.value === "object"
          ? (unpacked.value as Record<string, unknown>)
          : {};
      const effectiveStoredAt = Number.isFinite(unpacked.storedAt)
        ? unpacked.storedAt
        : row.storedAt.getTime();
      const expiresAt = Math.min(
        sourceExpiresAtMs,
        effectiveStoredAt + (ttlSeconds ?? instanceLookupTtl(row.key)) * 1000,
      );
      if (expiresAt <= nowMs) continue;
      entries.push({
        module: info.module,
        ...(typeof value.reportId === "string" && /^agr_[a-zA-Z0-9]+$/.test(value.reportId)
          ? { reportRef: value.reportId }
          : {}),
        provider:
          providers[info.providerRef] ??
          providers[decodeURIComponent(info.providerRef)] ??
          undefined,
        source: info.source as DataCacheEntry["source"],
        country: info.country,
        language: info.language,
        keyword: info.keyword ?? (typeof value.keyword === "string" ? value.keyword : null),
        token: `dbl:${row.id}`,
        expiresAt: new Date(expiresAt).toISOString(),
      });
    }
    return { available: true, cursor: nextCursor, entries };
  } catch {
    return { entries: [], cursor, available: false };
  }
}

export async function removeLookupDataCache(projectId: string, token: string) {
  assertValidProjectId(projectId);
  const id = token.startsWith("dbl:") ? token.slice(4) : token;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return "invalid" as const;
  try {
    const row = await prisma.providerLookupCache.findFirst({
      where: { id, projectId },
      select: { id: true, key: true },
    });
    if (!row || !identifyProjectCacheKey(row.key, projectId)) return "invalid" as const;
    const sharedKey = sharedPromptResearchKey(row.key);
    const locked = await isProviderLookupLocked(sharedKey ?? row.key);
    if (locked === undefined) return "unavailable" as const;
    if (locked) return "busy" as const;
    if (sharedKey) {
      await prisma.providerLookupCache.deleteMany({
        where: { key: { in: [row.key, sharedKey] } },
      });
    } else {
      await prisma.providerLookupCache.deleteMany({
        where: { id: row.id, projectId },
      });
    }
    return "removed" as const;
  } catch {
    return "unavailable" as const;
  }
}

export type StoredLookupIdentity = {
  target: string;
  provider: string;
  scope: string;
} & (
  | { module: "backlinks"; includeSubdomains: boolean; mode: "as_is" | "one_per_domain" }
  | { module: "domain_overview"; locationCode: number; languageCode: string }
);

export async function removeStoredLookupCopies(projectId: string, identity: StoredLookupIdentity) {
  if (!/^[a-zA-Z0-9_-]+$/.test(projectId)) return "invalid" as const;
  try {
    if (identity.module === "backlinks") {
      const keys = [100, 300, 500, 1000].map((resultLimit) =>
        backlinksCacheKey({
          includeSubdomains: identity.includeSubdomains,
          mode: identity.mode,
          projectId,
          provider: identity.provider,
          resultLimit,
          scope: identity.scope === "page" ? "page" : "site",
          target: identity.target,
        }),
      );
      const locked = await anyProviderLookupLocked(keys);
      if (locked === undefined) return "unavailable" as const;
      if (locked) return "busy" as const;
      await prisma.providerLookupCache.deleteMany({
        where: { projectId, key: { in: keys } },
      });
      return "removed" as const;
    }
    const rows = await prisma.providerLookupCache.findMany({
      where: { projectId, module: "domain_overview" },
      select: { id: true, key: true },
    });
    const matched = rows.filter((row) => {
      const info = identifyProjectCacheKey(row.key, projectId);
      return (
        info?.module === "domain_overview" &&
        info.keyword === identity.target &&
        info.providerRef === identity.provider &&
        info.scope === identity.scope &&
        info.country === String(identity.locationCode) &&
        info.language.toLowerCase() === identity.languageCode.toLowerCase()
      );
    });
    const overviewKey = domainOverviewCacheKey({
      languageCode: identity.languageCode,
      locationCode: identity.locationCode,
      module: "overview",
      projectId,
      provider: identity.provider,
      scope: identity.scope === "subdomain" ? "subdomain" : "root",
      target: identity.target,
    });
    const lockKeys = [...new Set([...matched.map((row) => row.key), overviewKey])];
    const locked = await anyProviderLookupLocked(lockKeys);
    if (locked === undefined) return "unavailable" as const;
    if (locked) return "busy" as const;
    if (matched.length) {
      await prisma.providerLookupCache.deleteMany({
        where: { id: { in: matched.map((row) => row.id) }, projectId },
      });
    }
    return "removed" as const;
  } catch {
    return "unavailable" as const;
  }
}
