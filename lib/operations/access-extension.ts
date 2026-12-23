import "server-only";

export function withRequestAccessScope<T>(run: () => Promise<T>): Promise<T> {
  return run();
}

export type RequestAccessOptions = {
  provider?: string;
  dataSource?: string;
  live?: boolean;
};

export type OperationAccessScope = {
  runId?: string | null;
  rankCheckId?: string | null;
  queuedBatchId?: string | null;
};

export async function assertRequestAccess(
  _projectId: string,
  _options?: RequestAccessOptions,
): Promise<void> {}

export async function assertRequestAccessInTransaction(
  _tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient,
  _projectId: string,
  _options?: Pick<RequestAccessOptions, "dataSource">,
): Promise<void> {}

export async function syncRequestCooldownMs(
  _projectId: string,
  _dataSource: string,
  defaultMs: number,
): Promise<number> {
  return defaultMs;
}

export async function assertOperationAccess(
  _projectId: string,
  _scope?: OperationAccessScope,
): Promise<void> {}

/** Core/self-hosted deployment has no subscription authority; native business/key/fence guards remain mandatory. */
export async function assertOperationAccessInTransaction(
  _tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient,
  _projectId: string,
  _scope?: { rankCheckId: string },
): Promise<void> {}

export async function resolveOwnersPaidCoverage(
  ownerIds: readonly string[],
  _now?: Date,
): Promise<Set<string>> {
  return new Set(ownerIds);
}

export async function resolveOwnersWithoutRequestAccess(
  _ownerIds: readonly string[],
  _now?: Date,
): Promise<Set<string>> {
  return new Set();
}

export async function resolveFreeSearchConsoleProjects(
  _projectIds: readonly string[],
  _now?: Date,
): Promise<Set<string>> {
  return new Set();
}
