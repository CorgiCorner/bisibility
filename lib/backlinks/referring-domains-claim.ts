import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { appendSummary } from "./append-claim";
import { BacklinksSnapshotExpiredError } from "./errors";
import type { ReferringDomainsPageData } from "./types";

type SnapshotRecord = {
  id: string;
  projectId: string;
  summary: unknown;
};

export type ReferringDomainsClaim = {
  pendingSummary: Prisma.InputJsonObject;
  previousSummary: Prisma.JsonObject;
  token: string;
};

function finishSummaryWithVersion(summary: Prisma.JsonObject): Prisma.InputJsonObject {
  const { _rdPending: _removed, _rdVersion, ...rest } = summary;
  const version = typeof _rdVersion === "number" && Number.isFinite(_rdVersion) ? _rdVersion : 0;
  return { ...rest, _rdVersion: version + 1 } as Prisma.InputJsonObject;
}

/** Fence concurrent referring-domains fetches on the same snapshot so pages cannot interleave or double-charge. */
export async function claimReferringDomainsUpdate(
  snapshot: SnapshotRecord,
): Promise<ReferringDomainsClaim> {
  const summary = appendSummary(snapshot.summary);
  if (summary._rdPending || summary._appendPending) {
    throw new BacklinksSnapshotExpiredError();
  }
  const token = randomUUID();
  const pendingSummary = { ...summary, _rdPending: token } as Prisma.InputJsonObject;
  const result = await prisma.backlinkSnapshot.updateMany({
    where: {
      id: snapshot.id,
      projectId: snapshot.projectId,
      summary: { equals: summary },
    },
    data: { summary: pendingSummary },
  });
  if (result.count !== 1) {
    throw new BacklinksSnapshotExpiredError();
  }
  return { pendingSummary, previousSummary: summary, token };
}

export async function releaseUnsentReferringDomainsUpdate(
  snapshot: SnapshotRecord,
  claim: ReferringDomainsClaim,
): Promise<void> {
  await prisma.backlinkSnapshot.updateMany({
    where: {
      id: snapshot.id,
      projectId: snapshot.projectId,
      summary: { equals: claim.pendingSummary },
    },
    data: { summary: claim.previousSummary as Prisma.InputJsonObject },
  });
}

export async function finishReferringDomainsUpdate(
  snapshot: SnapshotRecord,
  claim: ReferringDomainsClaim,
  pageData: ReferringDomainsPageData,
  costCentsIncrement: number,
): Promise<void> {
  const result = await prisma.backlinkSnapshot.updateMany({
    where: {
      id: snapshot.id,
      projectId: snapshot.projectId,
      summary: { equals: claim.pendingSummary },
    },
    data: {
      costCents: { increment: costCentsIncrement },
      referringDomains: pageData as Prisma.InputJsonValue,
      summary: finishSummaryWithVersion(claim.previousSummary),
    },
  });
  if (result.count !== 1) {
    throw new BacklinksSnapshotExpiredError();
  }
}
