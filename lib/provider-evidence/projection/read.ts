import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { QUEUED_SOURCE_EVIDENCE_SCHEMA_VERSION } from "@/lib/rank-check/queued-source-schema";
import { type EvidenceProjection, projectCheckEvidence } from "./model";

/** Constant query count for any page; caller supplies an already authorized project. */
export async function readCheckEvidenceRows(
  projectId: string,
  input: { checkIds?: readonly string[]; where?: Prisma.RankCheckWhereInput },
  db: Pick<
    Prisma.TransactionClient,
    "rankCheck" | "providerDispatchIdentity" | "providerRecoveryCandidate"
  > = prisma,
) {
  if (input.checkIds?.length === 0) return [];
  const checks = await db.rankCheck.findMany({
    where: {
      AND: [
        { keyword: { projectId } },
        input.where ?? {},
        ...(input.checkIds
          ? [
              {
                OR: [
                  { id: { in: [...input.checkIds] } },
                  { publicId: { in: [...input.checkIds] } },
                ],
              },
            ]
          : []),
      ],
    },
    select: {
      attemptCount: true,
      id: true,
      publicId: true,
      provider: true,
      position: true,
      status: true,
      checkedAt: true,
      recoveryRestoredAt: true,
      recoveryProvenance: true,
      partialEvidence: {
        where: { schemaVersion: { not: QUEUED_SOURCE_EVIDENCE_SCHEMA_VERSION } },
        select: { kind: true, returnedDepth: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
    },
  });
  const ids = checks.map((check) => check.id);
  if (!ids.length) return [];
  const identities = await db.providerDispatchIdentity.findMany({
    where: { projectId, rankCheckId: { in: ids } },
    select: {
      rankCheckId: true,
      operationPk: true,
      provider: true,
      operation: { select: { providerOperationEvidence: true } },
    },
  });
  const candidates = identities.length
    ? await db.providerRecoveryCandidate.findMany({
        where: { rankCheckId: { in: ids }, accountingOnly: true },
        select: { operationPk: true },
      })
    : [];
  const accountingOnly = new Set(candidates.map(({ operationPk }) => operationPk));
  const byCheck = new Map<string, typeof identities>();
  for (const identity of identities) {
    const group = byCheck.get(identity.rankCheckId) ?? [];
    group.push(identity);
    byCheck.set(identity.rankCheckId, group);
  }
  return checks.map((check) => ({
    id: check.publicId ?? check.id,
    position: check.position,
    projection: projectCheckEvidence(
      check,
      (byCheck.get(check.id) ?? []).map((identity) => ({
        operationPk: identity.operationPk,
        provider: identity.provider,
        accountingOnly: accountingOnly.has(identity.operationPk),
        evidence: identity.operation.providerOperationEvidence,
      })),
    ),
  }));
}

export async function readCheckEvidence(
  ...args: Parameters<typeof readCheckEvidenceRows>
): Promise<Map<string, EvidenceProjection | null>> {
  return new Map(
    (await readCheckEvidenceRows(...args)).map(({ id, projection }) => [id, projection]),
  );
}
