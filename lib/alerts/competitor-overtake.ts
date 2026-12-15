import { domainMatches, normalizeDomain } from "@/lib/domains/normalize";
import { ANY_TRACKED_COMPETITOR } from "./schema";

function normalizedList(values: readonly string[] | undefined): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const normalized = normalizeDomain(value);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/**
 * Returns the canonical domains that newly outranked the project (`afterAbove` includes them while
 * `beforeAbove` did not). For the `"*"` wildcard ("any tracked competitor"), tracked competitors are
 * resolved with subdomain rollup matching organic SERP comparison semantics.
 */
export function findOvertakingCompetitors(
  ruleDomain: string | null | undefined,
  beforeAbove: readonly string[] | undefined,
  afterAbove: readonly string[] | undefined,
  trackedDomains: readonly string[] = [],
): string[] {
  const raw = ruleDomain?.trim();
  if (!raw) return [];

  const beforeHosts = normalizedList(beforeAbove);
  const afterHosts = normalizedList(afterAbove);

  if (raw === ANY_TRACKED_COMPETITOR) {
    const tracked = normalizedList(trackedDomains);
    const ownerForHost = (host: string) =>
      tracked
        .filter((domain) => domainMatches(host, domain))
        .sort((left, right) => right.length - left.length)[0];
    const wasAboveSet = new Set(
      beforeHosts.flatMap((host) => {
        const owner = ownerForHost(host);
        return owner ? [owner] : [];
      }),
    );
    const isAboveSet = new Set(
      afterHosts.flatMap((host) => {
        const owner = ownerForHost(host);
        return owner ? [owner] : [];
      }),
    );
    return [...isAboveSet].filter((domain) => !wasAboveSet.has(domain)).sort();
  }

  const target = normalizeDomain(raw);
  if (!target) return [];
  return afterHosts.includes(target) && !beforeHosts.includes(target) ? [target] : [];
}

/**
 * Matches either a specific competitor domain or the `"*"` wildcard ("any tracked competitor")
 * across two consecutive SERP snapshots.
 */
export function matchesCompetitorOvertake(
  ruleDomain: string | null | undefined,
  beforeAbove: readonly string[] | undefined,
  afterAbove: readonly string[] | undefined,
  trackedDomains: readonly string[] = [],
): boolean {
  return findOvertakingCompetitors(ruleDomain, beforeAbove, afterAbove, trackedDomains).length > 0;
}
