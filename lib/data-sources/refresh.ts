import "server-only";

import { requestSearchInsightsSync } from "@/lib/search-insights/sync/sync-now";
import { requestAnalyticsSync } from "@/lib/traffic/request-sync";
import { loadDataSources } from "./load";
import type { DataSourceStatus, RefreshableSource } from "./model";
import { workerAvailable } from "./schedule-times";

export type RefreshSkipReason =
  "activation_required" | "cooldown" | "needs_reauth" | "not_connected" | "paused" | "unavailable";

export type RefreshOutcome = {
  id: RefreshableSource;
  nextAllowedAt: string | null;
  reason: RefreshSkipReason | null;
  status: "fresh" | "queued" | "skipped";
};

export type SyncRequest =
  | { status: "fresh" | "queued" }
  | { nextAllowedAt?: string; reason: RefreshSkipReason; status: "skipped" };

const skipped = (reason: RefreshSkipReason, nextAllowedAt?: string): SyncRequest => ({
  reason,
  status: "skipped",
  ...(nextAllowedAt ? { nextAllowedAt } : {}),
});

/** What the stored state already answers, before anything is written. */
function settledBefore(status: DataSourceStatus): SyncRequest | null {
  if (status.state === "not_connected") return skipped("not_connected");
  if (status.state === "needs_reauth") return skipped("needs_reauth");
  if (status.state === "blocked_by_plan") return skipped("activation_required");
  if (status.reason === "paused") return skipped("paused");
  if (status.refreshing) return { status: "queued" };
  return workerAvailable() ? null : skipped("unavailable");
}

async function syncSearchConsole(
  input: { actorId: string | null; projectId: string },
  current: DataSourceStatus,
): Promise<SyncRequest> {
  const result = await requestSearchInsightsSync(input);
  switch (result.status) {
    case "queued":
    case "already_running":
      return { status: "queued" };
    case "cooldown":
      return current.state === "ok"
        ? { status: "fresh" }
        : skipped("cooldown", result.nextAllowedAt);
    case "no_connection":
      // The connection exists, or its state would have answered already: its credentials are unusable.
      return skipped("needs_reauth");
    default:
      return skipped(result.status);
  }
}

/**
 * Asks the worker to update the free sources of one project and returns at once. Parallel calls
 * join the sync that is already pending. No source here can create a provider charge.
 * Precondition: the caller has authorized the actor to write to this project.
 */
export async function refreshDataSources(input: {
  actorId: string | null;
  now: Date;
  projectId: string;
  sources: readonly RefreshableSource[];
}): Promise<RefreshOutcome[]> {
  const { actorId, now, projectId } = input;
  const statuses = (await loadDataSources([projectId], now)).get(projectId) ?? [];
  const request = { actorId, projectId };
  return Promise.all(
    [...new Set(input.sources)].map(async (id): Promise<RefreshOutcome> => {
      const current = statuses.find((status) => status.id === id);
      if (!current) throw new Error("Data source status is missing.");
      const result =
        settledBefore(current) ??
        (id === "search_console"
          ? await syncSearchConsole(request, current)
          : await requestAnalyticsSync({ ...request, now }));
      return {
        id,
        nextAllowedAt: result.status === "skipped" ? (result.nextAllowedAt ?? null) : null,
        reason: result.status === "skipped" ? result.reason : null,
        status: result.status,
      };
    }),
  );
}
