import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { EvidenceProjection } from "@/lib/provider-evidence/projection/model";
import { readCheckEvidenceRows } from "@/lib/provider-evidence/projection/read";
export type RankResultEvidence = { projection: EvidenceProjection; position: number | null };
export async function readRankResultEvidence(
  tx: Prisma.TransactionClient,
  projectId: string,
  checkIds: readonly string[],
) {
  const rows = await readCheckEvidenceRows(projectId, { checkIds }, tx);
  return new Map<string, RankResultEvidence>(
    rows.flatMap(({ id, position, projection }) =>
      projection?.result === "partial" || projection?.result === "recovered"
        ? [[id, { projection, position }]]
        : [],
    ),
  );
}
