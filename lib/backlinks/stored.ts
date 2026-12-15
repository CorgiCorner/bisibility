import "server-only";
import { prisma } from "@/lib/db/prisma";
import { demoResearchFreshUntil, demoResearchStorageState } from "@/lib/demo/research-storage";
import type { Prisma } from "@/lib/generated/prisma/client";
import { instanceLookupTtl, projectCacheTtl } from "@/lib/provider-lookups/project-cache-policy";
import type {
  BacklinkRowMode,
  BacklinkTargetScope,
  ReferringDomainRow,
} from "@/lib/providers/types";
import { backlinksPaymentHistory } from "./payment-history";
import { backlinksSnapshotReference } from "./snapshot-reference";
import { unknownBacklinksSnapshotId } from "./source-filter";
import { normalizeBacklinksTarget } from "./target";
import type {
  BacklinksHistoryMonth,
  BacklinksRow,
  BacklinksSnapshot,
  BacklinksSummary,
  ReferringDomainsPageData,
} from "./types";

const MODE_KEY = "_mode";
const PROVIDER_KEY = "_provider";

type SnapshotWithRows = Omit<
  Prisma.BacklinkSnapshotGetPayload<{ include: { rows: true } }>,
  "referringDomains"
> & { referringDomains?: unknown };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numeric(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function snapshotMode(summary: unknown): BacklinkRowMode {
  return record(summary)[MODE_KEY] === "one_per_domain" ? "one_per_domain" : "as_is";
}

export function snapshotProvider(summary: unknown) {
  const provider = record(summary)[PROVIDER_KEY];
  return typeof provider === "string" && provider.trim() ? provider : "unknown";
}

function publicSummary(value: unknown): BacklinksSummary {
  const source = record(value);
  return {
    backlinksTotal: numeric(source.backlinksTotal),
    brokenBacklinks: numeric(source.brokenBacklinks),
    brokenPages: numeric(source.brokenPages),
    dofollowPct: numeric(source.dofollowPct),
    domainRank: numeric(source.domainRank),
    lostBacklinks: numeric(source.lostBacklinks),
    lostReferringDomains: numeric(source.lostReferringDomains),
    newBacklinks: numeric(source.newBacklinks),
    newReferringDomains: numeric(source.newReferringDomains),
    referringDomainsTotal: numeric(source.referringDomainsTotal),
    referringPages: numeric(source.referringPages),
    spamScore: numeric(source.spamScore),
  };
}

export function publicReferringDomains(value: unknown): ReferringDomainsPageData | null {
  const source = record(value);
  if (!Array.isArray(source.rows) || typeof source.fetchedAt !== "string") return null;
  const rows: ReferringDomainRow[] = source.rows.flatMap((item) => {
    const row = record(item);
    if (typeof row.domain !== "string" || !row.domain) return [];
    return [
      {
        backlinks: numeric(row.backlinks),
        dofollowBacklinks: numeric(row.dofollowBacklinks),
        domain: row.domain,
        firstSeen: typeof row.firstSeen === "string" && row.firstSeen ? row.firstSeen : null,
        lostAt: typeof row.lostAt === "string" && row.lostAt ? row.lostAt : null,
        rank: numeric(row.rank),
        referringPages: numeric(row.referringPages),
        spamScore: numeric(row.spamScore),
      },
    ];
  });
  const hasMore = typeof source.hasMore === "boolean" ? source.hasMore : undefined;
  const nextOffset =
    typeof source.nextOffset === "number" &&
    Number.isFinite(source.nextOffset) &&
    source.nextOffset >= 0
      ? Math.trunc(source.nextOffset)
      : undefined;
  return {
    fetchedAt: source.fetchedAt,
    fetchedCount: Math.max(rows.length, Math.trunc(numeric(source.fetchedCount))),
    ...(hasMore !== undefined ? { hasMore } : {}),
    ...(nextOffset !== undefined ? { nextOffset } : {}),
    rows,
    totalCount: Math.max(rows.length, Math.trunc(numeric(source.totalCount))),
  };
}

function publicHistory(value: unknown): BacklinksHistoryMonth[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const source = record(item);
    if (typeof source.month !== "string") return [];
    return [
      {
        lostLinks: numeric(source.lostLinks),
        lostReferringDomains: numeric(source.lostReferringDomains),
        month: source.month,
        newLinks: numeric(source.newLinks),
        newReferringDomains: numeric(source.newReferringDomains),
      },
    ];
  });
}

function dateString(value: Date | string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : null;
}

function publicRow(row: SnapshotWithRows["rows"][number]): BacklinksRow {
  return {
    anchor: row.anchor,
    domainAuthority: row.domainAuthority,
    firstSeen: dateString(row.firstSeen),
    flags: row.flags.filter(
      (flag): flag is BacklinksRow["flags"][number] =>
        flag === "nofollow" ||
        flag === "ugc" ||
        flag === "sponsored" ||
        flag === "image" ||
        flag === "sitewide",
    ),
    linksCount: row.linksCount,
    lostAt: dateString(row.lostAt),
    sourceDomain: row.sourceDomain,
    sourceUrl: row.sourceUrl ?? "",
    spamScore: row.spamScore,
    status: row.status === "new" || row.status === "lost" ? row.status : "active",
    targetUrl: row.targetUrl,
  };
}

function visibleBacklinksRows(rows: BacklinksRow[], now: Date) {
  const cutoff = now.getTime() - 90 * 24 * 60 * 60 * 1000;
  return rows.filter(
    (row) =>
      row.status !== "lost" || (row.lostAt !== null && new Date(row.lostAt).getTime() >= cutoff),
  );
}

export function snapshotEnvelope(
  snapshot: SnapshotWithRows,
  input: { cached: boolean; costCents: number; now: Date; rows?: BacklinksRow[] },
): BacklinksSnapshot {
  const rows = input.rows ?? snapshot.rows.map(publicRow);
  const referringDomains = publicReferringDomains(
    (snapshot as { referringDomains?: unknown }).referringDomains,
  );
  return {
    ...backlinksPaymentHistory(snapshot.summary),
    snapshotRef: backlinksSnapshotReference(snapshot),
    cached: input.cached,
    cachedUntil: new Date(
      Math.min(
        snapshot.expiresAt.getTime(),
        snapshot.fetchedAt.getTime() + projectCacheTtl(instanceLookupTtl("bl:")) * 1000,
      ),
    ).toISOString(),
    costCents: input.costCents,
    fetchedAt: snapshot.fetchedAt.toISOString(),
    fetchedRowCount: snapshot.fetchedRowCount,
    history: publicHistory(snapshot.history),
    ...(record(snapshot.summary)._historyUnavailable === true ? { historyUnavailable: true } : {}),
    includeSubdomains: snapshot.includeSubdomains,
    ok: true,
    provider: snapshotProvider(snapshot.summary),
    ...(referringDomains ? { referringDomains } : {}),
    rows: visibleBacklinksRows(rows, input.now),
    summary: publicSummary(snapshot.summary),
    target: snapshot.target,
    targetScope: snapshot.targetScope === "page" ? "page" : "site",
    totalRowsAvailable: snapshot.totalRowsAvailable,
  };
}

export async function findStoredBacklinks(input: {
  includeSubdomains: boolean;
  mode: BacklinkRowMode;
  now?: Date;
  projectId: string;
  provider?: string;
  target: string;
  targetScope?: BacklinkTargetScope;
}) {
  const normalized = normalizeBacklinksTarget(input.target, input.targetScope);
  const unknownId =
    input.provider === "unknown"
      ? await unknownBacklinksSnapshotId({
          includeSubdomains: normalized.scope === "site" && input.includeSubdomains,
          mode: input.mode,
          projectId: input.projectId,
          scope: normalized.scope,
          target: normalized.target,
        })
      : null;
  if (input.provider === "unknown" && !unknownId) return null;
  const snapshot = await prisma.backlinkSnapshot.findFirst({
    include: { rows: { orderBy: { id: "asc" } } },
    orderBy: { fetchedAt: "desc" },
    where: {
      ...(unknownId
        ? { id: unknownId }
        : input.provider
          ? { AND: [{ summary: { equals: input.provider, path: [PROVIDER_KEY] } }] }
          : {}),
      includeSubdomains: normalized.scope === "site" ? input.includeSubdomains : false,
      projectId: input.projectId,
      summary: { equals: input.mode, path: [MODE_KEY] },
      target: normalized.target,
      targetScope: normalized.scope,
    },
  });
  if (!snapshot) return null;
  if (input.provider === "unknown" && snapshotProvider(snapshot.summary) !== "unknown") return null;
  return storedBacklinksResult(snapshot, input.now);
}

export async function readBacklinksSnapshot(projectId: string, id: string) {
  const snapshot = await prisma.backlinkSnapshot.findFirst({
    include: { rows: { orderBy: { id: "asc" } } },
    where: { id, projectId },
  });
  return snapshot ? storedBacklinksResult(snapshot) : null;
}

function storedBacklinksResult(snapshot: SnapshotWithRows, now?: Date) {
  const freshUntil = demoResearchFreshUntil([snapshot.fetchedAt]);
  if (!freshUntil) return null;
  return {
    ...snapshotEnvelope(snapshot, { cached: true, costCents: 0, now: snapshot.fetchedAt }),
    ...demoResearchStorageState({ freshUntil, now, savedAt: snapshot.fetchedAt }),
  };
}

export async function listStoredBacklinks(input: { now?: Date; projectId: string }) {
  const snapshots = await prisma.backlinkSnapshot.findMany({
    orderBy: { fetchedAt: "desc" },
    select: {
      fetchedAt: true,
      includeSubdomains: true,
      summary: true,
      target: true,
      targetScope: true,
    },
    where: { projectId: input.projectId },
  });
  return snapshots.flatMap((snapshot) => {
    const freshUntil = demoResearchFreshUntil([snapshot.fetchedAt]);
    if (!freshUntil) return [];
    return [
      {
        includeSubdomains: snapshot.includeSubdomains,
        mode: snapshotMode(snapshot.summary),
        provider: snapshotProvider(snapshot.summary),
        target: snapshot.target,
        targetScope: snapshot.targetScope === "page" ? "page" : "site",
        ...demoResearchStorageState({ freshUntil, now: input.now, savedAt: snapshot.fetchedAt }),
      },
    ];
  });
}
