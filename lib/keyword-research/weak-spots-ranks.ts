import "server-only";
import {
  readProviderLookupCacheEntries,
  writeProviderLookupCacheEntries,
} from "@/lib/provider-lookups/cache";
import {
  DOMAIN_RANK_TTL_SECONDS,
  projectCacheTtl,
} from "@/lib/provider-lookups/project-cache-policy";
import { getDomain } from "tldts";
import { rankMissing, type StoredSerpCheck } from "./weak-spots-store";

type RankCacheEntry = { fetchedAt: string; rank: number | null };
type RankOwner = { connectionId: string; projectId: string };

/** Known answers by host. Null means the provider answered and has no rank for that host. */
export type DomainRanks = Map<string, number | null>;

function rankCacheKey(owner: RankOwner, domain: string) {
  return `dr:v1:${owner.projectId}:${owner.connectionId}:${domain}`;
}

/**
 * The host, then its registrable domain when the host is a subdomain. Shared hosting suffixes
 * count as registries, so a hosted site never borrows the rank of its host.
 */
export function rankTargets(domain: string) {
  const registrable = getDomain(domain, { allowPrivateDomains: true });
  return registrable && registrable !== domain ? [domain, registrable] : [domain];
}

export function missingRankTargets(checks: Iterable<StoredSerpCheck>) {
  const targets = new Set<string>();
  for (const check of checks)
    for (const result of check.results)
      if (result.domain && rankMissing(result))
        for (const target of rankTargets(result.domain)) targets.add(target);
  return [...targets];
}

export async function readDomainRanks(
  owner: RankOwner,
  targets: readonly string[],
): Promise<DomainRanks> {
  const keys = new Map(targets.map((target) => [rankCacheKey(owner, target), target]));
  const entries = await readProviderLookupCacheEntries<RankCacheEntry>([...keys.keys()]);
  const ranks: DomainRanks = new Map();
  for (const [key, entry] of entries ?? []) {
    const target = keys.get(key);
    if (target) ranks.set(target, entry.rank);
  }
  return ranks;
}

export async function writeDomainRanks(owner: RankOwner, ranks: DomainRanks) {
  const fetchedAt = new Date().toISOString();
  await writeProviderLookupCacheEntries<RankCacheEntry>(
    new Map(
      [...ranks].map(
        ([target, rank]) => [rankCacheKey(owner, target), { fetchedAt, rank }] as const,
      ),
    ),
    projectCacheTtl(DOMAIN_RANK_TTL_SECONDS),
  );
}

/**
 * Fills only ranks whose needed targets were answered. The host's own rank wins, except zero: a
 * subdomain without links of its own still stands on the authority of its registrable domain.
 */
export function applyDomainRanks(check: StoredSerpCheck, ranks: DomainRanks): StoredSerpCheck {
  return {
    ...check,
    results: check.results.map((result) => {
      if (!result.domain || !rankMissing(result)) return result;
      const answers = rankTargets(result.domain).map((target) => ranks.get(target));
      const linked = answers.find((rank) => rank);
      if (linked === undefined && answers.includes(undefined)) return result;
      return {
        ...result,
        domainRank: linked ?? answers.find((rank) => rank === 0) ?? null,
        rankChecked: true,
      };
    }),
  };
}
