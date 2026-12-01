import "server-only";

import { prisma } from "@/lib/db/prisma";
import { isActivationRequiredError } from "@/lib/operations/access-error";
import {
  type FirstSyncIntentClient,
  type FirstTrafficSyncIntentClaim,
  finishFirstTrafficSyncIntent,
} from "./first-sync-intent-claim";
import { syncTrafficForProject } from "./sync";

export { FIRST_TRAFFIC_SYNC_STALE_CLAIM_MINUTES } from "./first-sync-intent-state";

type SyncProject = (
  projectId: string,
  now: Date,
  scheduledFor?: Date | null,
  options?: {
    connectionId?: string;
    analyticsTrigger?: "unknown";
  },
) => Promise<unknown>;

type RunClaimedFirstTrafficSyncIntentOptions = {
  client?: FirstSyncIntentClient;
  syncProject?: SyncProject;
};

export type RunClaimedFirstTrafficSyncIntentResult = {
  connectionId: string;
  projectId: string;
  reclaimed: boolean;
} & ({ status: "finished" } | { status: "skipped"; reason: "activation_required" });

export async function runClaimedFirstTrafficSyncIntent(
  claimed: FirstTrafficSyncIntentClaim,
  options: RunClaimedFirstTrafficSyncIntentOptions = {},
): Promise<RunClaimedFirstTrafficSyncIntentResult> {
  const client = options.client ?? prisma;
  const now = claimed.firstSyncStartedAt;
  console.info("[traffic] worker started first sync", {
    connectionId: claimed.id,
    projectId: claimed.projectId,
    reclaimed: claimed.reclaimed,
    requestedAt: claimed.firstSyncRequestedAt.toISOString(),
  });
  const identity = {
    connectionId: claimed.id,
    projectId: claimed.projectId,
    reclaimed: claimed.reclaimed,
  };
  let result: RunClaimedFirstTrafficSyncIntentResult;
  // The request gate lives in syncTrafficForProject, the only production adapter, so the
  // refusal arrives here as its error; a gate on an injected adapter would test only itself.
  try {
    await (options.syncProject ?? syncTrafficForProject)(claimed.projectId, now, null, {
      connectionId: claimed.id,
      analyticsTrigger: "unknown",
    });
    result = { ...identity, status: "finished" };
  } catch (error) {
    if (!isActivationRequiredError(error)) throw error;
    result = { ...identity, status: "skipped", reason: "activation_required" };
  }
  await finishFirstTrafficSyncIntent(claimed, client);
  return result;
}
