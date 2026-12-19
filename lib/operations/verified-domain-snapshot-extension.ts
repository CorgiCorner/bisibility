import "server-only";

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
