import "server-only";

import type { Prisma, SiteAuditRun } from "@/lib/generated/prisma/client";
import type { FrontierEntry } from "./run-contract";
import { urlHash } from "./target";

export const URL_DISCOVERY_LIMITATION =
  "The URL discovery limit was reached. This audit may not include every reachable page.";

type FrontierProgress = Pick<
  SiteAuditRun,
  "budgetPages" | "pagesCrawled" | "frontierEntries" | "frontierCountedThrough"
>;

export function auditFrontierCount(
  tx: Prisma.TransactionClient,
  runId: string,
  progress: FrontierProgress,
) {
  // Old workers increment pagesCrawled without updating the count.
  return progress.frontierEntries !== null &&
    progress.frontierCountedThrough === progress.pagesCrawled
    ? progress.frontierEntries
    : tx.siteAuditFrontier.count({ where: { runId } });
}

/** The caller holds the run row lock until the observed page and counter commit together. */
export async function extendAuditFrontier(
  tx: Prisma.TransactionClient,
  runId: string,
  current: FrontierProgress,
  entry: FrontierEntry,
  finalUrl: string,
  discovered: string[],
) {
  const count = await auditFrontierCount(tx, runId, current);
  const candidates = new Map<string, Prisma.SiteAuditFrontierCreateManyInput>();
  const alias = finalUrl !== entry.url ? urlHash(finalUrl) : null;
  if (alias)
    candidates.set(alias, {
      runId,
      urlHash: alias,
      url: finalUrl,
      depth: entry.depth,
      state: "done",
    });
  for (const url of discovered) {
    const hash = urlHash(url);
    if (!candidates.has(hash))
      candidates.set(hash, { runId, urlHash: hash, url, depth: entry.depth + 1 });
  }
  const capacity = current.budgetPages * 2;
  if (!candidates.size) return { frontierEntries: count, discoveryLimited: count > capacity };

  const existing = await tx.siteAuditFrontier.findMany({
    where: { runId, urlHash: { in: [...candidates.keys()] } },
    select: { urlHash: true, state: true },
  });
  for (const row of existing) candidates.delete(row.urlHash);
  if (alias && existing.some((row) => row.urlHash === alias && row.state === "queued")) {
    await tx.siteAuditFrontier.update({
      where: { runId_urlHash: { runId, urlHash: alias } },
      data: { state: "done" },
    });
  }
  const remaining = Math.max(0, capacity - count);
  const fresh = [...candidates.values()];
  const admitted = fresh.slice(0, remaining);
  const written = admitted.length
    ? (await tx.siteAuditFrontier.createMany({ data: admitted })).count
    : 0;
  return {
    frontierEntries: count + written,
    discoveryLimited:
      count > capacity || fresh.slice(remaining).some((row) => row.state !== "done"),
  };
}
