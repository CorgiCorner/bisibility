import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";

/** Use the same lock order for admission and transfers between accounts. */
export async function lockResourceOwners(tx: Prisma.TransactionClient, ownerIds: string[]) {
  for (const ownerId of [...new Set(ownerIds)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`resource-capacity:${ownerId}`}))`;
  }
}

/**
 * A transfer holds its project exclusively; a write that skips the owner lock holds the project
 * shared, so the transfer counts after that write and the write sees the new owner. Take this
 * lock before any owner lock.
 */
export async function lockResourceProject(
  tx: Prisma.TransactionClient,
  projectId: string,
  mode: "shared" | "exclusive",
) {
  const key = `resource-project:${projectId}`;
  if (mode === "shared")
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${key}))`;
  else await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
