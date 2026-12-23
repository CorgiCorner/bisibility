/** Pure freshness rules for the stored data of one project. No database and no clock access. */

export const DATA_SOURCE_IDS = [
  "rankings",
  "search_console",
  "analytics",
  "page_indexing",
  "site_audit",
  "ai_visibility",
] as const;
export type DataSourceId = (typeof DATA_SOURCE_IDS)[number];

export const DATA_SOURCE_STATES = [
  "ok",
  "stale",
  "never",
  "not_connected",
  "needs_reauth",
  "blocked_by_plan",
  "failed",
] as const;
export type DataSourceState = (typeof DATA_SOURCE_STATES)[number];

export const DATA_SOURCE_REFRESH_KINDS = ["free", "paid", "none"] as const;
export type DataSourceRefresh = (typeof DATA_SOURCE_REFRESH_KINDS)[number];

/** The sources a refresh request may name. Nothing here can create a provider charge. */
export const REFRESHABLE_SOURCES = ["search_console", "analytics"] as const;
export type RefreshableSource = (typeof REFRESHABLE_SOURCES)[number];

export type DataSourceStatus = {
  id: DataSourceId;
  lastSuccessAt: Date | null;
  nextAt: Date | null;
  /** Machine-readable cause of a failed or paused source. Never provider text. */
  reason: string | null;
  refresh: DataSourceRefresh;
  /** A sync is queued or running now. */
  refreshing: boolean;
  state: DataSourceState;
};

export type ConnectionState = "connected" | "needs_reauth" | "not_connected" | "not_required";

export type DataSourceFacts = {
  blockedByPlan: boolean;
  connection: ConnectionState;
  /** The newest finished attempt failed and no later attempt succeeded. */
  failed: boolean;
  lastSuccessAt: Date | null;
  nextAt: Date | null;
  reason?: string | null;
  refreshing: boolean;
  /** Null: the source has no cadence, so its data never goes stale on its own. */
  staleAfterMs: number | null;
};

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** A daily sync that missed one full run is stale; the extra half day absorbs a late run. */
export const DAILY_SYNC_STALE_MS = 1.5 * DAY_MS;

const rankingStaleMs: Record<string, number> = {
  daily: 2 * DAY_MS,
  monthly: 35 * DAY_MS,
  weekly: 9 * DAY_MS,
};

/**
 * The shortest cadence among the tracked keywords decides, so one overdue daily keyword is
 * visible. A custom cron or a manual project has no fixed age limit.
 */
export function rankingsStaleAfter(frequencies: Iterable<string>): number | null {
  let shortest: number | null = null;
  for (const frequency of frequencies) {
    const limit = rankingStaleMs[frequency];
    if (limit !== undefined && (shortest === null || limit < shortest)) shortest = limit;
  }
  return shortest;
}

const refreshKind: Record<DataSourceId, DataSourceRefresh> = {
  ai_visibility: "none",
  analytics: "free",
  page_indexing: "none",
  rankings: "paid",
  search_console: "free",
  site_audit: "none",
};

/** The blocker the user has to clear first wins; the age of the data only matters after that. */
function stateFor(facts: DataSourceFacts, now: Date): DataSourceState {
  if (facts.connection === "not_connected") return "not_connected";
  if (facts.connection === "needs_reauth") return "needs_reauth";
  if (facts.blockedByPlan) return "blocked_by_plan";
  if (facts.failed) return "failed";
  if (!facts.lastSuccessAt) return "never";
  const age = now.getTime() - facts.lastSuccessAt.getTime();
  return facts.staleAfterMs !== null && age > facts.staleAfterMs ? "stale" : "ok";
}

export function dataSourceStatus(
  id: DataSourceId,
  facts: DataSourceFacts,
  now: Date,
): DataSourceStatus {
  const state = stateFor(facts, now);
  const runs = state !== "not_connected" && state !== "needs_reauth" && state !== "blocked_by_plan";
  return {
    id,
    lastSuccessAt: facts.lastSuccessAt,
    // A source that cannot run has no next time, whatever its schedule says.
    nextAt: runs ? facts.nextAt : null,
    reason: facts.reason ?? null,
    refresh: refreshKind[id],
    refreshing: runs && facts.refreshing,
    state,
  };
}
