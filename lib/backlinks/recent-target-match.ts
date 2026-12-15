import { normalizeBacklinksTarget } from "@/lib/backlinks/target";
import type { BacklinkTargetScope } from "@/lib/providers/types";

export type RecentBacklinksMatchCandidate = {
  cachedUntil: string;
  target: string;
  targetScope: BacklinkTargetScope;
};

function isUnexpired(cachedUntil: string, now: Date) {
  return new Date(cachedUntil).getTime() > now.getTime();
}

export function resolveBacklinksPageEntry<T extends RecentBacklinksMatchCandidate>({
  defaultTarget,
  explicitTarget,
  now = new Date(),
  recentTargets,
  requestedScope,
}: {
  defaultTarget: string;
  explicitTarget: string;
  now?: Date;
  recentTargets: readonly T[];
  requestedScope?: string | null;
}) {
  const trimmedExplicit = explicitTarget.trim();
  const explicitScope =
    requestedScope === "page" || requestedScope === "site" ? requestedScope : undefined;

  if (trimmedExplicit) {
    let normalized: { scope: BacklinkTargetScope; target: string } | null = null;
    try {
      normalized = normalizeBacklinksTarget(trimmedExplicit, explicitScope);
    } catch {
      normalized = null;
    }
    const initialTarget = normalized?.target ?? trimmedExplicit;
    const initialScope: BacklinkTargetScope = normalized?.scope ?? explicitScope ?? "site";
    const matched = normalized
      ? (recentTargets.find(
          (item) =>
            isUnexpired(item.cachedUntil, now) &&
            item.targetScope === normalized.scope &&
            item.target === normalized.target,
        ) ?? null)
      : null;
    return {
      initialScope: matched?.targetScope ?? initialScope,
      initialTarget,
      matchedRecent: matched,
    };
  }

  let normalizedDefault: { scope: BacklinkTargetScope; target: string } | null = null;
  if (defaultTarget.trim()) {
    try {
      normalizedDefault = normalizeBacklinksTarget(defaultTarget, "site");
    } catch {
      normalizedDefault = null;
    }
  }
  const unexpired = recentTargets.filter((item) => isUnexpired(item.cachedUntil, now));
  const defaultSite = normalizedDefault?.target ?? null;
  const matchedDefault = defaultSite
    ? (unexpired.find((item) => item.targetScope === "site" && item.target === defaultSite) ??
      unexpired.find(
        (item) =>
          item.targetScope === "site" &&
          (item.target.endsWith(`.${defaultSite}`) || defaultSite.endsWith(`.${item.target}`)),
      ) ??
      null)
    : null;

  return {
    initialScope: matchedDefault?.targetScope ?? ("site" as BacklinkTargetScope),
    initialTarget: matchedDefault?.target ?? "",
    matchedRecent: matchedDefault,
  };
}
