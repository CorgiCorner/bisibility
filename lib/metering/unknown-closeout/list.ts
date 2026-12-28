import type { Prisma } from "@/lib/generated/prisma/client";
import { Prisma as SQL } from "@/lib/metering/store/host-sql";
import {
  actionableUnknownAccounting,
  finalReceiptJoin,
} from "@/lib/provider-usage/reconcile-state";

/** Own-key requests that keep a connection paused. The preview decides which of them qualify. */
export async function listUnknownCloseoutCandidates(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  query: { namespace: string; after?: string },
  now = new Date(),
) {
  const rows = await tx.$queryRaw<
    {
      operationId: string;
      expectedVersion: number;
      operation: string;
      project: string;
      connection: string;
      createdAt: Date;
    }[]
  >(SQL.sql`
    SELECT o.operation_id AS "operationId",o.version AS "expectedVersion",o.input->>'operation' AS operation,
      p."publicId" AS project,c."publicId" AS connection,o.created_at AS "createdAt"
    FROM metering_operation o ${finalReceiptJoin}
    JOIN provider_connections c ON c.id=o.input->'scope'->>'connection' AND c.provider='dataforseo'
    JOIN projects p ON p.id=o.input->'scope'->>'group' AND p.id=c."projectId"
    WHERE o.namespace=${query.namespace} AND o.input->>'fundingSource'='byok'
      AND o.state IN ('dispatch_intended','pending') AND ${actionableUnknownAccounting}
      AND o.created_at<=${new Date(now.getTime() - 15 * 60000)}
      AND o.operation_id COLLATE "C">${query.after ?? ""} COLLATE "C"
    ORDER BY o.operation_id COLLATE "C" LIMIT 25`);
  return { operations: rows, next: rows.length === 25 ? (rows.at(-1)?.operationId ?? null) : null };
}
