import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Usage bookkeeping for one provider connection: writes `lastUsedAt` and nothing else. Raw SQL
 * keeps `updatedAt` unchanged, because a sealed rank payment consent is bound to that
 * revision and a completed check must not invalidate the rest of the run it paid for.
 * Configuration changes still go through the model and still move the revision.
 */
export async function recordProviderConnectionUse(
  db: Pick<Prisma.TransactionClient, "$executeRaw">,
  connectionId: string,
  usedAt: Date,
) {
  await db.$executeRaw`
    UPDATE provider_connections SET "lastUsedAt" = ${usedAt} WHERE id = ${connectionId}`;
}
