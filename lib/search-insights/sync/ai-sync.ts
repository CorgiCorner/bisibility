import "server-only";

import { evaluateAiSearchMetricChangeAfterSync } from "@/lib/alerts/ai-search-evaluate";
import {
  setAnalyticsSyncConnection,
  withAnalyticsSyncScope,
} from "@/lib/analytics/analytics-sync-scope";
import { prisma } from "@/lib/db/prisma";
import { activationRefusalOf } from "@/lib/operations/access-error";
import { assertRequestAccess, withRequestAccessScope } from "@/lib/operations/access-extension";
import {
  createGscSearchAnalyticsSession,
  type GscSearchAnalyticsSession,
} from "@/lib/providers/analytics/gsc-search-analytics";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { markProviderNeedsReauth } from "@/lib/providers/auth-state";
import { ProviderRateLimitedError } from "@/lib/providers/rate-limit";
import { isProjectSyncPaused } from "@/lib/schedules/sync-pauses";
import {
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
  SEARCH_INSIGHTS_AI_SOURCE,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import { dateFromKey, pacificToday } from "@/lib/search-insights/dates";
import { probeFreshness } from "./aggregate";
import { fetchAiAggregateRange } from "./ai-aggregate";
import { syncAiPageDayPartition } from "./ai-partitions";
import {
  type AiPageBatchCursor,
  type AiSearchSyncResult,
  STOP_SURFACES_STATUSES,
} from "./ai-sync-contract";
import { targetPageDays } from "./ai-sync-page-days";
import { aiSyncHistoryStart, readAiSyncTarget, sharedImportPause } from "./ai-sync-target";
import { SEARCH_INSIGHTS_SOURCE, type SearchInsightsConnection } from "./credentials";

export type { AiSearchSyncResult, AiSearchSyncStatus } from "./ai-sync-contract";

const DEFAULT_PAGE_DAYS_PER_RUN = 14;

type AiSearchSyncInput = {
  catchUp?: true | AiPageBatchCursor;
  analyticsTrigger?: "api" | "manual" | "scheduled" | "unknown";
  maxDaysPerRun?: number;
  now?: Date;
  projectId: string;
  searchType?: SearchInsightsAiSearchType;
  signal?: AbortSignal;
};

type AiSyncSession = { end: string; session: GscSearchAnalyticsSession };
type LoadAiSyncSession = (connection: SearchInsightsConnection) => Promise<AiSyncSession>;

async function createAiSyncSession(
  input: AiSearchSyncInput,
  connection: SearchInsightsConnection,
): Promise<AiSyncSession> {
  const session = await createGscSearchAnalyticsSession(connection.credentials, input.signal);
  const previous = input.catchUp;
  if (typeof previous === "object" && previous.property === connection.property) {
    return { end: previous.end, session };
  }
  const probe = await probeFreshness({
    now: input.now ?? new Date(),
    projectId: input.projectId,
    property: connection.property,
    session,
    source: SEARCH_INSIGHTS_AI_SOURCE,
  });
  return { end: probe.newestFinalizedDate, session };
}

async function runAiSearchSyncImpl(
  input: AiSearchSyncInput,
  loadSession?: LoadAiSyncSession,
): Promise<AiSearchSyncResult> {
  const searchType = input.searchType ?? "web";
  const maxDaysPerRun = input.maxDaysPerRun ?? DEFAULT_PAGE_DAYS_PER_RUN;
  const now = input.now ?? new Date();
  const target = await readAiSyncTarget(input.projectId);
  if (target.status !== "ready") {
    return { daysProcessed: 0, projectId: input.projectId, searchType, status: target.status };
  }
  const { connection, earliestTargetDate, importWhere } = target;
  const property = connection.property;

  setAnalyticsSyncConnection(connection.connectionId);
  let daysProcessed = 0;

  try {
    const { end, session } = await (loadSession?.(connection) ??
      createAiSyncSession({ ...input, now }, connection));
    input.signal?.throwIfAborted();
    const start = aiSyncHistoryStart(end, earliestTargetDate);
    const scope = { end, property, start };
    const result = { projectId: input.projectId, searchType, ...(input.catchUp && { scope }) };
    if (start > end) {
      return { ...result, daysProcessed: 0, status: "no_new_days" };
    }

    const previous = input.catchUp;
    if (
      typeof previous !== "object" ||
      previous.property !== property ||
      previous.start !== start
    ) {
      await fetchAiAggregateRange({
        end,
        projectId: input.projectId,
        property,
        searchType,
        session,
        signal: input.signal,
        start,
      });
    }

    const existing = await prisma.searchAnalyticsSyncPartition.findMany({
      select: { date: true, fetchedAt: true },
      where: {
        dataState: "final",
        date: { gte: dateFromKey(start), lte: dateFromKey(end) },
        dimensions: "page",
        projectId: input.projectId,
        property,
        searchType,
        source: SEARCH_INSIGHTS_AI_SOURCE,
      },
    });
    const eligible = targetPageDays(start, end, existing, pacificToday(now));
    const targetDays = eligible.slice(0, Math.max(0, maxDaysPerRun));

    for (const date of targetDays) {
      input.signal?.throwIfAborted();
      const projectPaused = await isProjectSyncPaused(input.projectId, "search_console_import");
      const currentImport = await prisma.searchAnalyticsImport.findUnique({
        select: { pausedReason: true },
        where: importWhere,
      });
      const pause = projectPaused ? "user_paused" : sharedImportPause(currentImport?.pausedReason);
      if (pause) {
        return { daysProcessed, projectId: input.projectId, searchType, status: pause };
      }
      input.signal?.throwIfAborted();
      await syncAiPageDayPartition({
        date,
        projectId: input.projectId,
        property,
        searchType,
        session,
        signal: input.signal,
      });
      daysProcessed += 1;
    }

    const remainingDays = eligible.length - targetDays.length;
    const nextBatch =
      targetDays.length > 0 && remainingDays > 0 ? { ...scope, remainingDays } : undefined;
    if (!input.catchUp || !nextBatch) {
      await evaluateAiSearchMetricChangeAfterSync({
        end,
        projectId: input.projectId,
        property,
        searchType,
      });
    }
    return {
      daysProcessed,
      ...result,
      ...(nextBatch && { nextBatch }),
      status: daysProcessed > 0 ? "synced" : "no_new_days",
    };
  } catch (error) {
    input.signal?.throwIfAborted();
    if (error instanceof ProviderRateLimitedError) {
      return { daysProcessed, projectId: input.projectId, searchType, status: "rate_limited" };
    }
    if (error instanceof ProviderAuthError) {
      // OAuth credentials belong to the shared "gsc" connection; never store "gsc_ai" as provider.
      await markProviderNeedsReauth({
        connectionId: connection.connectionId,
        notifyOps: false,
        projectId: input.projectId,
        provider: SEARCH_INSIGHTS_SOURCE,
      });
      return { daysProcessed, projectId: input.projectId, searchType, status: "needs_reauth" };
    }
    if (input.analyticsTrigger === "scheduled") throw error;
    console.error("[search-insights] AI search sync failed", {
      error,
      projectId: input.projectId,
      searchType,
    });
    return { daysProcessed, projectId: input.projectId, searchType, status: "failed" };
  }
}

function runAiSearchSurface(
  input: AiSearchSyncInput,
  loadSession?: LoadAiSyncSession,
): Promise<AiSearchSyncResult> {
  return withRequestAccessScope(async () => {
    input.signal?.throwIfAborted();
    const searchType = input.searchType ?? "web";
    const refused = await activationRefusalOf(
      assertRequestAccess(input.projectId, { dataSource: "gsc" }),
    );
    if (refused) {
      return { daysProcessed: 0, projectId: input.projectId, searchType, status: refused.reason };
    }
    return withAnalyticsSyncScope(
      {
        projectId: input.projectId,
        provider: SEARCH_INSIGHTS_SOURCE,
        trigger: input.analyticsTrigger ?? "unknown",
      },
      () => runAiSearchSyncImpl(input, loadSession),
      (result) =>
        result.status === "synced" ||
        result.status === "no_new_days" ||
        (result.status === "user_paused" && result.daysProcessed > 0),
    );
  });
}

export function runAiSearchSyncForProject(input: AiSearchSyncInput) {
  return runAiSearchSurface(input);
}

export async function runAiSearchSyncForProjectSurfaces(input: AiSearchSyncInput): Promise<void> {
  const run = { ...input, now: input.now ?? new Date() };
  const sessions = new Map<string, Promise<AiSyncSession>>();
  const loadSession: LoadAiSyncSession = (connection) => {
    const key = JSON.stringify([connection.connectionId, connection.property]);
    const existing = sessions.get(key);
    if (existing) return existing;
    const pending = createAiSyncSession(run, connection);
    sessions.set(key, pending);
    return pending;
  };

  const searchTypes = input.searchType ? [input.searchType] : SEARCH_INSIGHTS_AI_SEARCH_TYPES;
  let firstFailure: { error: unknown } | undefined;
  for (const searchType of searchTypes) {
    try {
      const result = await runAiSearchSurface({ ...run, searchType }, loadSession);
      // Quota, credentials and pauses apply to the shared connection.
      if (STOP_SURFACES_STATUSES.has(result.status)) break;
    } catch (error) {
      run.signal?.throwIfAborted();
      firstFailure ??= { error };
    }
  }
  if (firstFailure) throw firstFailure.error;
}
