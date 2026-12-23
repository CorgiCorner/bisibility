import "server-only";

import { queueAnalyticsDataSynced } from "@/lib/analytics/analytics-data-synced";
import { syncPlausibleConversions } from "@/lib/conversions/plausible-sync";
import { prisma } from "@/lib/db/prisma";
import { notifyProviderNeedsReauth } from "@/lib/notifications/provider-events";
import { activationRefusalOf, isActivationRequiredError } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { markProviderNeedsReauth } from "@/lib/providers/auth-state";
import { recordProviderConnectionUse } from "@/lib/providers/connection-usage";
import { classifyProviderFailure, type ProviderFailureClass } from "@/lib/providers/failure-class";
import { ProviderRateLimitedError } from "@/lib/providers/rate-limit";
import { getAnalyticsProvider } from "@/lib/providers/registry";
import {
  isUserActionableTrafficFailure,
  type TrafficFailureDiagnostic,
  trafficReauthReason,
} from "./failure-policy";
import { trafficRuntimeCredentials } from "./runtime-credentials";
import {
  hasPageStats,
  hasQueryStats,
  PAGE_STATS_LAG_DAYS,
  pruneTrafficSnapshots,
  QUERY_STATS_LAG_DAYS,
  QUERY_STATS_WINDOW_DAYS,
  statsWindow,
  type TrafficPruneSummary,
  type TrafficSnapshotSyncMetrics,
  upsertPageSnapshots,
  upsertQuerySnapshots,
} from "./snapshots";
import { addTrafficMetrics, emptyTrafficMetrics, warnIfTrafficTruncated } from "./sync-metrics";
import {
  notifyTrafficRun,
  recordTrafficOperationalRun,
  trafficFailureDiagnostic,
} from "./sync-observability";
import { hasPlatformProperty, type TrafficConnectionSkip } from "./traffic-connection-policy";
import {
  loadTrafficConnections,
  loadTrafficKeywords,
  type TrafficConnectionLoadOptions,
} from "./traffic-connections";

type TrafficSyncOptions = TrafficConnectionLoadOptions & {
  actorId?: string | null;
  analyticsTrigger?: "manual" | "scheduled" | "api" | "unknown";
};
export type TrafficSyncRunStatus =
  | "succeeded_with_data"
  | "succeeded_empty"
  | "deferred_rate_limit"
  | "failed"
  | "skipped_needs_reauth"
  | "not_applicable";
export type TrafficConnectionRun = TrafficSnapshotSyncMetrics & {
  connectionId: string;
  error?: string;
  errorClass?: ProviderFailureClass;
  provider: string;
  status: TrafficSyncRunStatus;
};
export type ProjectTrafficSyncSummary = {
  connections: number;
  keywordSnapshots: number;
  pageSnapshots: number;
  projectId: string;
  runs: TrafficConnectionRun[];
  skipped: TrafficConnectionSkip[];
};

export type TrafficProjectRunResult =
  | { ok: true; projectId: string; summary: ProjectTrafficSyncSummary }
  | { error: string; ok: false; projectId: string }
  | { ok: false; projectId: string; status: "skipped"; reason: "activation_required" };

export type SyncTrafficForAllProjectsResult = {
  projects: TrafficProjectRunResult[];
  pruned: TrafficPruneSummary;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown traffic sync error.";
}

const SEARCH_CONSOLE = "gsc";
const REDACTED_PROVIDER_ERROR = "Provider sync failed. See worker logs for details.";

export async function syncTrafficForProject(
  projectId: string,
  now: Date,
  scheduledFor: Date | null = null,
  options: TrafficSyncOptions = {},
): Promise<ProjectTrafficSyncSummary> {
  const refused = await activationRefusalOf(assertRequestAccess(projectId));
  // Without a paid plan only Search Console may still sync; every other source is skipped.
  if (refused) await assertRequestAccess(projectId, { dataSource: SEARCH_CONSOLE });
  const [connections, keywords] = await Promise.all([
    loadTrafficConnections(projectId, options),
    loadTrafficKeywords(projectId),
  ]);
  if (refused && !connections.some(({ provider }) => provider === SEARCH_CONSOLE)) throw refused;
  const summary: ProjectTrafficSyncSummary = {
    connections: 0,
    keywordSnapshots: 0,
    pageSnapshots: 0,
    projectId,
    runs: [],
    skipped: [],
  };

  for (const connection of connections) {
    if (refused && connection.provider !== SEARCH_CONSOLE) {
      summary.skipped.push({ provider: connection.provider, reason: "activation_required" });
      continue;
    }
    const startedAt = new Date();
    const metrics = emptyTrafficMetrics();
    let status: TrafficSyncRunStatus = "failed";
    let persistedError: string | undefined;
    let errorClass: ProviderFailureClass | undefined;
    let diagnostic: TrafficFailureDiagnostic | undefined;

    if (connection.status === "needs_reauth") {
      status = "skipped_needs_reauth";
      summary.skipped.push({ provider: connection.provider, reason: "needs_reauth" });
    } else {
      try {
        const provider = getAnalyticsProvider(connection.provider);
        const canQuery = hasQueryStats(provider);
        const canPage = hasPageStats(provider);
        const credentials = canQuery || canPage ? trafficRuntimeCredentials(connection) : null;
        const platform = hasPlatformProperty(connection.provider, credentials?.login);
        if (!credentials || platform) {
          status = "not_applicable";
          summary.skipped.push({
            provider: connection.provider,
            reason: platform ? "platform_property" : "no_capability",
          });
        } else {
          // Providers consume quota per request, so pre-consumption would double-count.
          // Isolate connections so one failure cannot skip later project sources.
          if (canQuery) {
            for (const windowDays of QUERY_STATS_WINDOW_DAYS) {
              const queryMetrics = await upsertQuerySnapshots(
                connection.provider,
                credentials,
                provider,
                keywords,
                statsWindow(now, QUERY_STATS_LAG_DAYS, windowDays),
              );
              addTrafficMetrics(metrics, queryMetrics);
              summary.keywordSnapshots += queryMetrics.rowsUpserted;
            }
            warnIfTrafficTruncated({
              connectionId: connection.id,
              metrics,
              projectId,
              provider: connection.provider,
            });
          }
          if (canPage) {
            const pageMetrics = await upsertPageSnapshots(
              projectId,
              connection.provider,
              credentials,
              provider,
              keywords,
              statsWindow(now, PAGE_STATS_LAG_DAYS),
            );
            addTrafficMetrics(metrics, pageMetrics);
            summary.pageSnapshots += pageMetrics.rowsUpserted;
          }

          status = metrics.rowsFetched === 0 ? "succeeded_empty" : "succeeded_with_data";
          summary.connections += 1;
          await recordProviderConnectionUse(prisma, connection.id, now);
          if (
            connection.provider === "gsc" ||
            connection.provider === "ga4" ||
            connection.provider === "plausible"
          ) {
            queueAnalyticsDataSynced({
              connectionId: connection.id,
              projectId,
              actorId: options.actorId,
              provider: connection.provider,
              trigger: options.analyticsTrigger ?? (scheduledFor ? "scheduled" : "unknown"),
              rowsStored: metrics.rowsUpserted,
            });
          }
          if (connection.provider === "plausible") {
            await syncPlausibleConversions(projectId, {
              now,
              scheduled: options.analyticsTrigger === "scheduled",
            });
          }
        }
      } catch (error) {
        errorClass = classifyProviderFailure(error);
        diagnostic = trafficFailureDiagnostic(error);
        if (isUserActionableTrafficFailure(errorClass)) {
          persistedError = REDACTED_PROVIDER_ERROR;
          const transitioned = await markProviderNeedsReauth({
            connectionId: connection.id,
            notifyOps: false,
            projectId,
            provider: connection.provider,
          });
          const reason = trafficReauthReason(diagnostic.googleReason);
          if (transitioned) {
            await notifyProviderNeedsReauth({
              connectionId: connection.id,
              failedAt: new Date(),
              projectId,
              provider: connection.provider,
              ...(reason ? { reason } : {}),
            }).catch(() => undefined);
          }
        } else if (error instanceof ProviderRateLimitedError) {
          status = "deferred_rate_limit";
          errorClass = undefined;
          diagnostic = undefined;
          summary.skipped.push({ provider: connection.provider, reason: "rate_limited" });
        } else {
          persistedError = REDACTED_PROVIDER_ERROR;
          console.error("[traffic] provider sync failed", {
            connectionId: connection.id,
            error,
            projectId,
            provider: connection.provider,
          });
        }
      }
    }

    const finishedAt = new Date();
    await recordTrafficOperationalRun({
      connection,
      diagnostic,
      error: persistedError,
      errorClass,
      finishedAt,
      metrics,
      projectId,
      scheduledFor,
      startedAt,
      status,
    });
    const run: TrafficConnectionRun = {
      ...metrics,
      connectionId: connection.id,
      ...(persistedError ? { error: persistedError } : {}),
      ...(errorClass ? { errorClass } : {}),
      provider: connection.provider,
      status,
    };
    summary.runs.push(run);
    await notifyTrafficRun(projectId, run, finishedAt);
  }

  return summary;
}

export async function syncTrafficForAllProjects(
  now = new Date(),
  scheduledFor: Date | null = null,
): Promise<SyncTrafficForAllProjectsResult> {
  const dailyFirstSyncCutoff = new Date(now);
  dailyFirstSyncCutoff.setUTCHours(0, 0, 0, 0);
  const projects = await prisma.project.findMany({
    select: { id: true },
    where: {
      providerConnections: {
        some: {
          enabled: true,
          kind: "analytics",
          OR: [
            { firstSyncRequestedAt: null },
            { firstSyncFinishedAt: { lt: dailyFirstSyncCutoff } },
          ],
          status: { in: ["connected", "needs_reauth"] },
        },
      },
    },
  });
  const results: TrafficProjectRunResult[] = [];

  for (const { id: projectId } of projects) {
    try {
      results.push({
        ok: true,
        projectId,
        summary: await syncTrafficForProject(projectId, now, scheduledFor, {
          dailyFirstSyncCutoff,
          analyticsTrigger: "scheduled",
        }),
      });
    } catch (error) {
      if (isActivationRequiredError(error)) {
        results.push({ ok: false, projectId, status: "skipped", reason: error.reason });
        continue;
      }
      console.error("[traffic] project sync failed", { error, projectId });
      results.push({ error: errorMessage(error), ok: false, projectId });
    }
  }

  return { projects: results, pruned: await pruneTrafficSnapshots(now) };
}
