import "server-only";

export function withRequestAccessScope<T>(run: () => Promise<T>): Promise<T> {
  return run();
}

export async function assertRequestAccess(_projectId: string): Promise<void> {}

export async function assertRequestAccessInTransaction(
  _tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient,
  _projectId: string,
): Promise<void> {}

export async function assertOperationAccess(_projectId: string): Promise<void> {}

/** Core/self-hosted deployment has no subscription authority; native business/key/fence guards remain mandatory. */
export async function assertOperationAccessInTransaction(
  _tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient,
  _projectId: string,
): Promise<void> {}
