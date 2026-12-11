import "server-only";

export function withRequestAccessScope<T>(run: () => Promise<T>): Promise<T> {
  return run();
}

export type RequestAccessOptions = {
  provider?: string;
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
): Promise<void> {}

export async function assertOperationAccess(
  _projectId: string,
  _scope?: OperationAccessScope,
): Promise<void> {}

/** Core/self-hosted deployment has no subscription authority; native business/key/fence guards remain mandatory. */
export async function assertOperationAccessInTransaction(
  _tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient,
  _projectId: string,
): Promise<void> {}

export async function resolveOwnersPaidCoverage(
  ownerIds: readonly string[],
  _now?: Date,
): Promise<Set<string>> {
  return new Set(ownerIds);
}

export type VerifiedDomainSnapshotResult = {
  status: "fetched" | "cached" | "skipped" | "failed";
  reason?: string;
};

export async function ensureVerifiedDomainOverviewSnapshot(_input: {
  projectId: string;
  method: "dns_txt" | "search_console" | "scheduled";
  now?: Date;
  ttlMs?: number;
}): Promise<VerifiedDomainSnapshotResult> {
  return { status: "skipped", reason: "self_hosted" };
}
