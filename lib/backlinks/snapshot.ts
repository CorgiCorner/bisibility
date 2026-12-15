import "server-only";
import type { ActionPaymentReceipt } from "@/lib/action-payment/contract";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { recordOverviewMetricPoint } from "@/lib/project-overview-refresh/metric-points";
import {
  instanceLookupTtl,
  projectCacheFreshness,
} from "@/lib/provider-lookups/project-cache-policy";
import type { BacklinkRowMode, BacklinkTargetScope } from "@/lib/providers/types";
import { snapshotMatchesProjectDomain } from "@/lib/queries/projects-overview-helpers";
import { completedAppendSummary } from "./append-evidence";
import { backlinksCachedUntil } from "./cache";
import { BacklinksSnapshotExpiredError } from "./errors";
import { retainedBacklinksPayment } from "./payment-history";
import { unknownBacklinksSnapshotId } from "./source-filter";
import { snapshotProvider } from "./stored";

export { snapshotEnvelope, snapshotMode, snapshotProvider } from "./stored";

import type { BacklinksHistoryMonth, BacklinksRow, BacklinksSummary } from "./types";

type SnapshotRecord = Prisma.BacklinkSnapshotGetPayload<object>;
type SnapshotLookupInput = {
  includeSubdomains: boolean;
  minRows: number;
  mode: BacklinkRowMode;
  now: Date;
  projectId: string;
  provider?: string;
  scope: BacklinkTargetScope;
  target: string;
};

function rowCompletenessWhere(minRows: number): Prisma.BacklinkSnapshotWhereInput {
  const totalRowsField = prisma.backlinkSnapshot?.fields?.totalRowsAvailable;
  if (!totalRowsField) {
    return { fetchedRowCount: { gte: minRows } };
  }
  return {
    OR: [{ fetchedRowCount: { gte: minRows } }, { fetchedRowCount: { gte: totalRowsField } }],
  };
}

function isCompleteSnapshot(
  snapshot: { fetchedRowCount: number; totalRowsAvailable?: number | null },
  minRows: number,
) {
  if (snapshot.fetchedRowCount >= minRows) return true;
  return (
    typeof snapshot.totalRowsAvailable === "number" &&
    snapshot.fetchedRowCount >= snapshot.totalRowsAvailable
  );
}

function snapshotLookupWhere(input: SnapshotLookupInput): Prisma.BacklinkSnapshotWhereInput {
  const andClauses: Prisma.BacklinkSnapshotWhereInput[] = [
    ...(input.provider ? [{ summary: { equals: input.provider, path: ["_provider"] } }] : []),
    projectCacheFreshness(input.now, instanceLookupTtl("bl:")),
    rowCompletenessWhere(input.minRows),
  ];
  return {
    AND: andClauses,
    expiresAt: { gt: input.now },
    includeSubdomains: input.includeSubdomains,
    projectId: input.projectId,
    summary: { equals: input.mode, path: ["_mode"] },
    target: input.target,
    targetScope: input.scope,
  };
}

export async function findBacklinksSnapshotMetadata(input: SnapshotLookupInput) {
  const found = await prisma.backlinkSnapshot.findFirst({
    orderBy: { fetchedAt: "desc" },
    select: { expiresAt: true, fetchedAt: true, fetchedRowCount: true, totalRowsAvailable: true },
    where: snapshotLookupWhere(input),
  });
  if (!found) return null;
  if (typeof found.fetchedRowCount === "number" && !isCompleteSnapshot(found, input.minRows)) {
    return null;
  }
  return { expiresAt: found.expiresAt, fetchedAt: found.fetchedAt };
}

export async function findBacklinksSnapshot(input: SnapshotLookupInput) {
  const unknownId = input.provider === "unknown" ? await unknownBacklinksSnapshotId(input) : null;
  if (input.provider === "unknown" && !unknownId) return null;
  const cutoff = new Date(input.now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const snapshot = await prisma.backlinkSnapshot.findFirst({
    include: {
      rows: {
        orderBy: { id: "asc" },
        where: { OR: [{ status: { not: "lost" } }, { lostAt: { gte: cutoff } }] },
      },
    },
    orderBy: { fetchedAt: "desc" },
    where: {
      ...snapshotLookupWhere({ ...input, provider: unknownId ? undefined : input.provider }),
      ...(unknownId ? { id: unknownId } : {}),
    },
  });
  if (!snapshot) return null;
  if (
    typeof snapshot.fetchedRowCount === "number" &&
    !isCompleteSnapshot(snapshot, input.minRows)
  ) {
    return null;
  }
  return input.provider === "unknown" && snapshotProvider(snapshot?.summary) !== "unknown"
    ? null
    : snapshot;
}

function rowData(row: BacklinksRow) {
  return {
    anchor: row.anchor,
    domainAuthority: row.domainAuthority,
    firstSeen: row.firstSeen ? new Date(row.firstSeen) : null,
    flags: row.flags,
    linksCount: row.linksCount,
    lostAt: row.lostAt ? new Date(row.lostAt) : null,
    sourceDomain: row.sourceDomain,
    sourceUrl: row.sourceUrl,
    spamScore: row.spamScore,
    status: row.status,
    targetUrl: row.targetUrl,
  };
}

export async function persistBacklinksSnapshot(input: {
  payment?: ActionPaymentReceipt;
  costCents: number;
  fetchedAt: Date;
  history: BacklinksHistoryMonth[];
  historyUnavailable?: boolean;
  includeSubdomains: boolean;
  mode: BacklinkRowMode;
  projectId: string;
  provider: string;
  rows: BacklinksRow[];
  scope: BacklinkTargetScope;
  summary: BacklinksSummary;
  target: string;
  totalRowsAvailable: number;
}) {
  const expiresAt = new Date(backlinksCachedUntil(input.fetchedAt));
  const created = await prisma.$transaction((tx) =>
    tx.backlinkSnapshot.create({
      data: {
        costCents: input.costCents,
        expiresAt,
        fetchedAt: input.fetchedAt,
        fetchedRowCount: input.rows.length,
        history: input.history as Prisma.InputJsonValue,
        includeSubdomains: input.includeSubdomains,
        projectId: input.projectId,
        rows: { create: input.rows.map(rowData) },
        summary: {
          ...(input.payment
            ? { _payment: retainedBacklinksPayment(input.payment, input.provider) }
            : {}),
          ...input.summary,
          _mode: input.mode,
          _provider: input.provider,
          ...(input.historyUnavailable ? { _historyUnavailable: true } : {}),
        } as Prisma.InputJsonObject,
        target: input.target,
        targetScope: input.scope,
        totalRowsAvailable: input.totalRowsAvailable,
      },
      include: { rows: true },
    }),
  );
  const projectRow =
    typeof prisma.project?.findUnique === "function"
      ? await Promise.resolve(
          prisma.project.findUnique({ where: { id: input.projectId }, select: { domain: true } }),
        ).catch(() => null)
      : null;
  if (projectRow && snapshotMatchesProjectDomain(projectRow.domain, input.target, input.scope)) {
    await recordOverviewMetricPoint({
      projectId: input.projectId,
      source: "backlinks",
      capturedAt: input.fetchedAt,
      domainRating: input.summary.domainRank,
      referringDomains: input.summary.referringDomainsTotal,
    });
  }
  return created;
}

export function findCurrentBacklinksSnapshot(input: {
  snapshotId?: string;
  fetchedRowCount?: number;
  includeSubdomains: boolean;
  now: Date;
  projectId: string;
  provider?: string;
  scope: BacklinkTargetScope;
  target: string;
}) {
  return prisma.backlinkSnapshot.findFirst({
    orderBy: { fetchedAt: "desc" },
    where: {
      ...(input.snapshotId ? { id: input.snapshotId, fetchedRowCount: input.fetchedRowCount } : {}),
      ...(input.provider
        ? { AND: [{ summary: { equals: input.provider, path: ["_provider"] } }] }
        : {}),
      ...projectCacheFreshness(input.now, instanceLookupTtl("bl:")),
      expiresAt: { gt: input.now },
      includeSubdomains: input.includeSubdomains,
      projectId: input.projectId,
      target: input.target,
      targetScope: input.scope,
    },
  });
}

export async function appendBacklinksRows(input: {
  payment?: ActionPaymentReceipt;
  costCents: number;
  rows: BacklinksRow[];
  snapshot: SnapshotRecord;
  claim: { token: string; summary: Prisma.InputJsonObject };
  totalRowsAvailable: number;
}) {
  const summary = {
    ...completedAppendSummary(input.snapshot),
    ...(input.payment
      ? {
          _appendPayment: retainedBacklinksPayment(
            input.payment,
            snapshotProvider(input.snapshot.summary),
          ),
        }
      : {}),
  };
  return prisma.$transaction(async (tx) => {
    const updated = await tx.backlinkSnapshot.updateMany({
      where: {
        id: input.snapshot.id,
        projectId: input.snapshot.projectId,
        fetchedRowCount: input.snapshot.fetchedRowCount,
        summary: { equals: input.claim.summary },
      },
      data: {
        costCents: { increment: input.costCents },
        fetchedRowCount: { increment: input.rows.length },
        summary,
        totalRowsAvailable: input.totalRowsAvailable,
      },
    });
    if (updated.count !== 1) throw new BacklinksSnapshotExpiredError();
    if (input.rows.length > 0)
      await tx.backlinkRow.createMany({
        data: input.rows.map((row) => ({ ...rowData(row), snapshotId: input.snapshot.id })),
      });
    return {
      costCents: input.snapshot.costCents + input.costCents,
      fetchedRowCount: input.snapshot.fetchedRowCount + input.rows.length,
      summary,
      totalRowsAvailable: input.totalRowsAvailable,
    };
  });
}
