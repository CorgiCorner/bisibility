import "server-only";

import {
  resolveEffectiveSchedule,
  summarizeEffectiveSchedules,
} from "@/lib/keywords/effective-schedule";
import {
  resolveFreeSearchConsoleProjects,
  resolveOwnersWithoutRequestAccess,
} from "@/lib/operations/access-extension";
import { effectiveInspectionMode } from "@/lib/presence/budget-mode";
import { cadenceIntervalMs, siteAuditCadenceSchema } from "@/lib/project-overview-refresh/schema";
import { readStoredGscProperty } from "@/lib/providers/analytics/gsc-credentials";
import { gscWebsiteProperty } from "@/lib/providers/analytics/gsc-property";
import { scheduledMaintenanceEnabled } from "@/lib/rank-check/scheduled-maintenance";
import { syncPauseKinds } from "@/lib/schedules/sync-pauses";
import { SEARCH_INSIGHTS_SOURCE } from "@/lib/search-insights/sync/credentials";
import {
  type ConnectionState,
  DAILY_SYNC_STALE_MS,
  DATA_SOURCE_IDS,
  DAY_MS,
  type DataSourceFacts,
  type DataSourceId,
  type DataSourceStatus,
  dataSourceStatus,
  rankingsStaleAfter,
} from "./model";
import { type DataSourceRows, readDataSourceRows } from "./read-rows";
import { envSwitch, nextMaintenanceRun } from "./schedule-times";

type ProjectFacts = {
  blockedByPlan: boolean;
  now: Date;
  projectId: string;
  rows: DataSourceRows;
  /** Search Console and the AI data it carries stay open for some projects without a paid plan. */
  searchConsoleBlocked: boolean;
};

const mine =
  (projectId: string) =>
  (row: { projectId: string }): boolean =>
    row.projectId === projectId;

function connectionState(status: string | undefined): ConnectionState {
  if (!status) return "not_connected";
  return status === "connected" ? "connected" : "needs_reauth";
}

function rankingFacts({ blockedByPlan, now, projectId, rows }: ProjectFacts): DataSourceFacts {
  const defaults = rows.settings.find((project) => project.id === projectId)?.defaults ?? null;
  const schedules = rows.keywords
    .filter(mine(projectId))
    .map((keyword) => resolveEffectiveSchedule(keyword.schedule, defaults, keyword.id, now));
  const run = rows.rankRuns.find(mine(projectId));
  return {
    blockedByPlan,
    connection: "not_required",
    failed: run?.status === "completed" && run.outcome === "failed",
    lastSuccessAt: rows.rankings.find(mine(projectId))?.lastCheckedAt ?? null,
    nextAt: schedules.length ? summarizeEffectiveSchedules(schedules).nextCheckAt : null,
    refreshing: run?.status === "queued" || run?.status === "running",
    staleAfterMs: rankingsStaleAfter(schedules.map(({ frequency }) => frequency)),
  };
}

function searchConsole({ projectId, rows }: ProjectFacts) {
  const connection = rows.connections.find(
    (row) => row.projectId === projectId && row.provider === SEARCH_INSIGHTS_SOURCE,
  );
  const property = readStoredGscProperty(connection?.credentialsEncrypted);
  return {
    // Stored credentials that cannot be read are fixed the same way as expired ones.
    connection: connection && !property ? "needs_reauth" : connectionState(connection?.status),
    property,
  } satisfies { connection: ConnectionState; property: unknown };
}

function searchConsoleFacts(input: ProjectFacts): DataSourceFacts {
  const { now, projectId, rows, searchConsoleBlocked } = input;
  const { connection, property } = searchConsole(input);
  const imported = rows.imports.find(
    (row) => row.projectId === projectId && row.property === property?.value,
  );
  const paused =
    imported?.pausedReason === "user" ||
    rows.pauses.some(
      (row) => row.projectId === projectId && row.kind === syncPauseKinds.search_console,
    );
  return {
    blockedByPlan: searchConsoleBlocked,
    connection: imported?.pausedReason === "needs_reauth" ? "needs_reauth" : connection,
    failed: imported?.state === "failed" || imported?.pausedReason === "error",
    lastSuccessAt: imported?.lastSyncFinishedAt ?? null,
    nextAt: paused ? null : nextMaintenanceRun("40 12 * * *", scheduledMaintenanceEnabled(), now),
    reason: paused ? "paused" : (imported?.pausedReason ?? imported?.lastErrorClass ?? null),
    refreshing:
      !paused &&
      (imported?.state === "queued" ||
        imported?.state === "running" ||
        Boolean(imported?.syncRequestedAt)),
    staleAfterMs: paused ? null : DAILY_SYNC_STALE_MS,
  };
}

function analyticsFacts({ blockedByPlan, now, projectId, rows }: ProjectFacts): DataSourceFacts {
  const connections = rows.connections.filter(
    (row) => row.projectId === projectId && row.provider !== SEARCH_INSIGHTS_SOURCE,
  );
  // One working connection is enough to have data, so the first connected one speaks for all.
  const connection = connections.find((row) => row.status === "connected") ?? connections[0];
  const run = rows.trafficRuns.find((row) => row.connectionId === connection?.id);
  const failed = run?.status === "failed";
  return {
    blockedByPlan,
    connection: connectionState(connection?.status),
    failed,
    lastSuccessAt: run?.lastSuccessAt ?? null,
    nextAt: nextMaintenanceRun(
      process.env.TRAFFIC_SYNC_CRON?.trim() || "45 5 * * *",
      envSwitch(process.env.TRAFFIC_SYNC_ENABLED),
      now,
    ),
    reason: failed
      ? (run?.errorClass ?? null)
      : run?.status === "deferred_rate_limit"
        ? "rate_limited"
        : null,
    refreshing: Boolean(connection?.firstSyncRequestedAt && !connection.firstSyncFinishedAt),
    staleAfterMs: DAILY_SYNC_STALE_MS,
  };
}

function pageIndexingFacts(input: ProjectFacts): DataSourceFacts {
  const { blockedByPlan, now, projectId, rows } = input;
  const { connection, property } = searchConsole(input);
  const day = rows.indexingDays.find(mine(projectId));
  const defaults = rows.settings.find((project) => project.id === projectId)?.defaults;
  const mode = effectiveInspectionMode(defaults?.inspectionBudgetMode);
  const paused =
    mode === "off" ||
    (mode === "fixed" && defaults?.inspectionDailyLimit === 0) ||
    rows.pauses.some(
      (row) => row.projectId === projectId && row.kind === syncPauseKinds.page_indexing,
    );
  const website = property ? gscWebsiteProperty(property.value) !== null : true;
  return {
    blockedByPlan,
    connection: website ? connection : "not_connected",
    failed: Boolean(day && day.checked === 0 && day.failed > 0),
    lastSuccessAt: day?.recordedAt ?? null,
    nextAt: paused
      ? null
      : nextMaintenanceRun(
          process.env.PRESENCE_SYNC_CRON?.trim() || "45 3 * * *",
          envSwitch(process.env.PRESENCE_SYNC_ENABLED),
          now,
        ),
    reason: paused ? "paused" : (day?.stop ?? null),
    refreshing: false,
    staleAfterMs: paused ? null : DAILY_SYNC_STALE_MS,
  };
}

function siteAuditFacts({ projectId, rows }: ProjectFacts): DataSourceFacts {
  const audit = rows.audits.find(mine(projectId));
  const schedule = rows.settings.find((project) => project.id === projectId)?.overviewSchedule;
  const interval = cadenceIntervalMs(
    siteAuditCadenceSchema.safeParse(schedule?.siteAuditCadence).data ?? "off",
  );
  const last = schedule?.lastSiteAuditAt ?? audit?.lastSuccessAt ?? null;
  // A small audit leaves no run row, so its success can be newer than the latest failed run.
  const failed =
    audit?.state === "failed" &&
    !(audit.lastSuccessAt && audit.latestRunAt && audit.lastSuccessAt > audit.latestRunAt);
  return {
    // Free includes site audits of verified domains, so the plan never blocks this source.
    blockedByPlan: false,
    connection: "not_required",
    failed,
    lastSuccessAt: audit?.lastSuccessAt ?? null,
    nextAt: interval && last ? new Date(last.getTime() + interval) : null,
    reason: failed || audit?.state === "paused" ? (audit?.stopReason ?? null) : null,
    refreshing: audit?.state === "queued" || audit?.state === "running",
    staleAfterMs: interval ? interval + 2 * DAY_MS : 35 * DAY_MS,
  };
}

function aiVisibilityFacts(input: ProjectFacts): DataSourceFacts {
  const { now, projectId, rows, searchConsoleBlocked } = input;
  const { connection, property } = searchConsole(input);
  const partition = rows.aiPartitions.find(
    (row) => row.projectId === projectId && row.property === property?.value,
  );
  return {
    blockedByPlan: searchConsoleBlocked,
    connection,
    failed: false,
    lastSuccessAt: partition?._max.fetchedAt ?? null,
    nextAt: nextMaintenanceRun("5 13 * * *", scheduledMaintenanceEnabled(), now),
    refreshing: false,
    staleAfterMs: DAILY_SYNC_STALE_MS,
  };
}

const factsBySource: Record<DataSourceId, (input: ProjectFacts) => DataSourceFacts> = {
  ai_visibility: aiVisibilityFacts,
  analytics: analyticsFacts,
  page_indexing: pageIndexingFacts,
  rankings: rankingFacts,
  search_console: searchConsoleFacts,
  site_audit: siteAuditFacts,
};

/**
 * Freshness of every stored source, keyed by internal project id.
 * Precondition: the caller has authorized its reader for every project it passes.
 */
export async function loadDataSources(
  projectIds: readonly string[],
  now: Date,
): Promise<Map<string, DataSourceStatus[]>> {
  if (projectIds.length === 0) return new Map();
  const rows = await readDataSourceRows([...projectIds]);
  const owners = new Map(rows.settings.map(({ id, ownerId }) => [id, ownerId]));
  const blockedOwners = await resolveOwnersWithoutRequestAccess([...owners.values()], now);
  const blockedProjects = [...owners].flatMap(([id, ownerId]) =>
    blockedOwners.has(ownerId) ? [id] : [],
  );
  const searchConsoleOpen = await resolveFreeSearchConsoleProjects(blockedProjects, now);
  return new Map(
    [...owners].map(([projectId, ownerId]) => {
      const blockedByPlan = blockedOwners.has(ownerId);
      const searchConsoleBlocked = blockedByPlan && !searchConsoleOpen.has(projectId);
      const input = { blockedByPlan, now, projectId, rows, searchConsoleBlocked };
      return [
        projectId,
        DATA_SOURCE_IDS.map((id) => dataSourceStatus(id, factsBySource[id](input), now)),
      ] as const;
    }),
  );
}
