import "server-only";
import { snapshotMetrics } from "./metrics";

export { snapshotMetrics } from "./metrics";

import type { PaidCallPayment } from "@/lib/action-payment/paid-call";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { recordOverviewMetricPoint } from "@/lib/project-overview-refresh/metric-points";
import { ProviderLookupSignal } from "@/lib/provider-lookups/paid-call";
import type { RequestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import type { ProviderRequestOrigin } from "@/lib/provider-usage/surface";
import type {
  DomainRankMetrics,
  HistoricalOverviewRow,
  RankedKeywordsPage,
  RelevantPagesResult,
} from "@/lib/providers/types";
import { snapshotMatchesProjectDomain } from "@/lib/queries/projects-overview-helpers";
import { withDomainOverviewCache } from "./cache";
import {
  domainOverviewCachedUntil,
  domainOverviewSnapshotCachedUntil,
  domainOverviewSnapshotFreshness,
} from "./cache-policy";
import type { DomainOverviewProject, DomainOverviewSource } from "./context";
import { readDomainOverviewFailure, type StoredDomainOverviewModule } from "./failure-details";
import { domainPaymentHistory } from "./payment-history";
import { fetchDomainOverviewMetrics } from "./provider-call";
import type { DomainOverviewResearchScope, DomainOverviewScope } from "./types";

type Snapshot = Prisma.DomainOverviewSnapshotGetPayload<object>;
type SnapshotKey = DomainOverviewResearchScope & {
  projectId: string;
  scope: DomainOverviewScope;
  target: string;
};
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function snapshotWhere(input: SnapshotKey) {
  return {
    projectId_target_scope_locationCode_languageCode: {
      languageCode: input.languageCode,
      locationCode: input.locationCode,
      projectId: input.projectId,
      scope: input.scope,
      target: input.target,
    },
  } as const;
}

export function shouldRollPrevious(previous: Date | string | null, next: Date | string | null) {
  return (
    previous !== null && next !== null && new Date(previous).getTime() !== new Date(next).getTime()
  );
}
function overviewJson(value: DomainRankMetrics | null) {
  return value === null ? Prisma.JsonNull : (value as Prisma.InputJsonObject);
}
function pageJson(value: StoredDomainOverviewModule<RankedKeywordsPage | RelevantPagesResult>) {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonObject);
}

function snapshotPage<T extends RankedKeywordsPage | RelevantPagesResult>(
  value: unknown,
): StoredDomainOverviewModule<T> {
  const failure = readDomainOverviewFailure(value);
  if (failure) return failure;
  const source = record(value);
  if (!Array.isArray(source.rows) || typeof source.costCents !== "number") return null;
  if (source.totalCount !== null && typeof source.totalCount !== "number") return null;
  return source as T;
}

export function domainOverviewSnapshotData(snapshot: Snapshot) {
  return {
    ...domainPaymentHistory(snapshot.overview),
    cachedUntil: domainOverviewSnapshotCachedUntil(snapshot),
    fetchedAt: snapshot.fetchedAt.toISOString(),
    overview: snapshotMetrics(snapshot.overview),
    previousFetchedAt: snapshot.previousFetchedAt?.toISOString() ?? null,
    previousOverview: snapshotMetrics(snapshot.previousOverview),
    previousSourceSnapshotAt: snapshot.previousSourceSnapshotAt?.toISOString() ?? null,
    provider: snapshot.provider,
    sourceSnapshotAt: snapshot.sourceSnapshotAt?.toISOString() ?? null,
  };
}

export function domainOverviewSnapshotModules(snapshot: Snapshot) {
  return {
    keywords: snapshotPage<RankedKeywordsPage>(snapshot.rankedKeywords),
    pages: snapshotPage<RelevantPagesResult>(snapshot.relevantPages),
  };
}

export function findDomainOverviewSnapshot(input: SnapshotKey & { now: Date; provider?: string }) {
  return prisma.domainOverviewSnapshot.findFirst({
    where: snapshotLookupWhere(input),
  });
}

function snapshotLookupWhere(input: SnapshotKey & { now: Date; provider?: string }) {
  return {
    ...domainOverviewSnapshotFreshness(input.now),
    languageCode: input.languageCode,
    locationCode: input.locationCode,
    projectId: input.projectId,
    ...(input.provider ? { provider: input.provider } : {}),
    scope: input.scope,
    target: input.target,
  };
}

export function findDomainOverviewSnapshotMetadata(
  input: SnapshotKey & { now: Date; provider?: string },
) {
  return prisma.domainOverviewSnapshot.findFirst({
    select: { cachedUntil: true, fetchedAt: true, overview: true, provider: true },
    where: snapshotLookupWhere(input),
  });
}

export async function persistDomainOverviewSnapshot(
  input: SnapshotKey & {
    fetchedAt: Date;
    overview: DomainRankMetrics | null;
    provider: string;
    sourceSnapshotAt: Date | null;
  },
) {
  const cachedUntil = new Date(domainOverviewCachedUntil(input.fetchedAt));
  const saved = await prisma.$transaction(async (tx) => {
    const where = snapshotWhere(input);
    const existing = await tx.domainOverviewSnapshot.findUnique({ where });
    if (!existing) {
      return tx.domainOverviewSnapshot.create({
        data: {
          cachedUntil,
          fetchedAt: input.fetchedAt,
          languageCode: input.languageCode,
          locationCode: input.locationCode,
          overview: overviewJson(input.overview),
          projectId: input.projectId,
          provider: input.provider,
          scope: input.scope,
          sourceSnapshotAt: input.sourceSnapshotAt,
          target: input.target,
        },
      });
    }
    const roll = shouldRollPrevious(existing.sourceSnapshotAt, input.sourceSnapshotAt);
    return tx.domainOverviewSnapshot.update({
      data: {
        cachedUntil,
        fetchedAt: input.fetchedAt,
        overview: overviewJson(input.overview),
        provider: input.provider,
        rankedKeywords: Prisma.DbNull,
        relevantPages: Prisma.DbNull,
        sourceSnapshotAt: input.sourceSnapshotAt,
        ...(roll
          ? {
              previousFetchedAt: existing.fetchedAt,
              previousOverview:
                existing.overview === null
                  ? Prisma.JsonNull
                  : (existing.overview as Prisma.InputJsonValue),
              previousSourceSnapshotAt: existing.sourceSnapshotAt,
            }
          : {}),
      },
      where,
    });
  });
  if (input.overview) {
    const projectRow =
      typeof prisma.project?.findUnique === "function"
        ? await Promise.resolve(
            prisma.project.findUnique({ where: { id: input.projectId }, select: { domain: true } }),
          ).catch(() => null)
        : null;
    if (projectRow && snapshotMatchesProjectDomain(projectRow.domain, input.target, input.scope)) {
      await recordOverviewMetricPoint({
        projectId: input.projectId,
        source: "domain_overview",
        capturedAt: input.fetchedAt,
        organicTraffic: input.overview.etv,
        organicKeywords: input.overview.count,
      });
    }
  }
  return saved;
}

export function persistDomainOverviewModules(
  input: SnapshotKey & {
    expectedFetchedAt: Date | string;
    keywords: StoredDomainOverviewModule<RankedKeywordsPage>;
    pages: StoredDomainOverviewModule<RelevantPagesResult>;
    provider: string;
  },
) {
  return prisma.domainOverviewSnapshot.updateMany({
    data: {
      rankedKeywords: pageJson(input.keywords),
      relevantPages: pageJson(input.pages),
    },
    where: {
      fetchedAt: new Date(input.expectedFetchedAt),
      languageCode: input.languageCode,
      locationCode: input.locationCode,
      projectId: input.projectId,
      provider: input.provider,
      scope: input.scope,
      target: input.target,
    },
  });
}

export function persistDomainOverviewHistory(
  input: SnapshotKey & { history: HistoricalOverviewRow[] },
) {
  return prisma.domainOverviewSnapshot.update({
    data: { history: input.history as Prisma.InputJsonValue },
    where: snapshotWhere(input),
  });
}
export async function resolveDomainOverviewSnapshot(
  input: SnapshotKey & {
    costLimit?: RequestCostLimit;
    beforeLoad?: () => void;
    payment?: () => PaidCallPayment | undefined;
    fresh?: boolean;
    key: string;
    origin: ProviderRequestOrigin;
    project: DomainOverviewProject;
    source: DomainOverviewSource;
  },
) {
  if (!input.fresh) {
    const stored = await findDomainOverviewSnapshot({
      ...input,
      now: new Date(),
      provider: input.source.provider.id,
    });
    if (stored) {
      return {
        cached: true,
        costCents: 0,
        data: domainOverviewSnapshotData(stored),
        durable: true,
        modules: domainOverviewSnapshotModules(stored),
      };
    }
  }
  const lookup = await withDomainOverviewCache({
    fresh: input.fresh,
    key: input.key,
    persist: false,
    read: async () => {
      const existing = await findDomainOverviewSnapshot({
        ...input,
        now: new Date(),
        provider: input.source.provider.id,
      });
      return existing ? { costCents: 0, data: domainOverviewSnapshotData(existing) } : null;
    },
    load: async () => {
      input.beforeLoad?.();
      const result = await fetchDomainOverviewMetrics({
        costLimit: input.costLimit,
        payment: input.payment?.(),
        languageCode: input.languageCode,
        origin: input.origin,
        locationCode: input.locationCode,
        projectId: input.projectId,
        scope: input.scope,
        source: input.source,
        target: input.target,
      });
      const fetchedAt = new Date();
      const stored = await persistDomainOverviewSnapshot({
        ...input,
        fetchedAt,
        overview: result.metrics,
        provider: input.source.provider.id,
        sourceSnapshotAt: result.sourceSnapshotAt ? new Date(result.sourceSnapshotAt) : null,
      });
      return { costCents: result.costCents, data: domainOverviewSnapshotData(stored) };
    },
  });
  if (lookup.status === "contended") {
    throw new ProviderLookupSignal({ ok: false, reason: "in_progress", resetAt: lookup.resetAt });
  }
  return {
    cached: lookup.cached,
    costCents: lookup.cached ? 0 : lookup.value.costCents,
    data: lookup.value.data,
    durable: false,
    modules: { keywords: null, pages: null },
  };
}
