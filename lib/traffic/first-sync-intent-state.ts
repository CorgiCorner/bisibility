export const FIRST_TRAFFIC_SYNC_STALE_CLAIM_MINUTES = 35;

/** Traffic runs that stored the provider's answer for the day, an empty answer included. */
export const SUCCESSFUL_TRAFFIC_RUN_STATUSES = ["succeeded_with_data", "succeeded_empty"] as const;

type FirstSyncConnectionState = {
  enabled: boolean;
  kind: string;
  status: string;
};

export type FirstSyncIntentFields = {
  firstSyncFinishedAt: null;
  firstSyncRequestedAt: Date;
  firstSyncStartedAt: null;
};

function isEnabledConnectedAnalytics(connection: FirstSyncConnectionState | null) {
  return (
    connection?.enabled === true &&
    connection.kind === "analytics" &&
    connection.status === "connected"
  );
}

export function firstSyncIntentOnConnect(
  before: FirstSyncConnectionState | null,
  after: FirstSyncConnectionState,
  now = new Date(),
  refresh = false,
): FirstSyncIntentFields | Record<never, never> {
  if (!isEnabledConnectedAnalytics(after) || (isEnabledConnectedAnalytics(before) && !refresh))
    return {};
  return {
    firstSyncFinishedAt: null,
    firstSyncRequestedAt: now,
    firstSyncStartedAt: null,
  };
}

export function firstTrafficSyncClaimStaleBefore(now: Date) {
  return new Date(now.getTime() - FIRST_TRAFFIC_SYNC_STALE_CLAIM_MINUTES * 60 * 1000);
}
