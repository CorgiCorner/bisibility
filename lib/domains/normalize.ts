export function normalizeDomain(value: string) {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  try {
    return new URL(candidate).hostname.replace(/^www\./, "").replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

/**
 * Matches a candidate host against a target domain, including subdomains (e.g. `blog.example.com`
 * matches `example.com`). Used for organic SERP visibility and domain-wide metrics.
 */
export function domainMatches(candidate: string | null | undefined, target: string) {
  const normalizedCandidate = candidate ? normalizeDomain(candidate) : null;
  const normalizedTarget = normalizeDomain(target);
  return Boolean(
    normalizedCandidate &&
      normalizedTarget &&
      (normalizedCandidate === normalizedTarget ||
        normalizedCandidate.endsWith(`.${normalizedTarget}`)),
  );
}

/**
 * Matches a candidate host against an exact normalized target host (`www.` stripped, no subdomains).
 * Used when attribution must stay scoped to a specific hostname rather than rolling up subdomains.
 */
export function domainMatchesExactHost(
  candidate: string | null | undefined,
  target: string | null | undefined,
): boolean {
  const normalizedCandidate = candidate ? normalizeDomain(candidate) : null;
  const normalizedTarget = target ? normalizeDomain(target) : null;
  return Boolean(
    normalizedCandidate && normalizedTarget && normalizedCandidate === normalizedTarget,
  );
}
