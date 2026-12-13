import "server-only";

import { noteAnalyticsRowsStored } from "@/lib/analytics/analytics-sync-scope";
import { prisma } from "@/lib/db/prisma";
import type { GscSearchAnalyticsSession } from "@/lib/providers/analytics/gsc-search-analytics";
import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_ANALYTICS_ROW_LIMIT,
  SEARCH_INSIGHTS_AI_SOURCE,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import { addDays, dateFromKey } from "@/lib/search-insights/dates";
import { lockAiPartition } from "./ai-partition-lock";
import { assertRequestedProperty } from "./credentials";
import { accountSearchAnalyticsRequests } from "./request-usage";
import { chunk, numberValue } from "./rows";

const AGGREGATE_DIMENSIONS = "date";
const AGGREGATE_DATA_STATE = "final";
const AGGREGATE_CHUNK_SIZE = 100;
const AGGREGATE_TRANSACTION_TIMEOUT_MS = 120_000;

export type AiAggregateRangeResult =
  | { firstDataDate: string; kind: "data_found"; returnedDays: number }
  | { kind: "before_history" | "no_data"; returnedDays: number };

function validDateKey(key: string | undefined) {
  if (!key) return null;
  try {
    dateFromKey(key);
    return key;
  } catch {
    return null;
  }
}

function enumerateDates(start: string, end: string) {
  const dates: string[] = [];
  for (let current = start; current <= end; current = addDays(current, 1)) {
    dates.push(current);
  }
  return dates;
}

/**
 * Fetches generativeAi daily aggregates (`dimensions: ["date"]`) across the requested span,
 * clamped to Google's `2026-05-18` history floor, and replaces the entire fetched span in
 * `search_analytics_ai_daily` so recalculated zero-row days never leave stale figures behind.
 */
export async function fetchAiAggregateRange(input: {
  end: string;
  projectId: string;
  property: string;
  searchType?: SearchInsightsAiSearchType;
  session: GscSearchAnalyticsSession;
  signal?: AbortSignal;
  start: string;
}): Promise<AiAggregateRangeResult> {
  const searchType = input.searchType ?? "web";
  const start = input.start < GSC_GEN_AI_HISTORY_START ? GSC_GEN_AI_HISTORY_START : input.start;
  if (start > input.end) {
    return { kind: "before_history", returnedDays: 0 };
  }

  assertRequestedProperty(input.session.property, input.property);
  const startedAt = Date.now();
  let requestAttemptId: string | null = null;
  const session = accountSearchAnalyticsRequests({
    onSuccessfulAttempt: (id) => {
      requestAttemptId = id;
    },
    operation: "aggregate",
    projectId: input.projectId,
    property: input.property,
    session: input.session,
    source: SEARCH_INSIGHTS_AI_SOURCE,
  });
  const envelope = await session.fetchEnvelope({
    dataState: AGGREGATE_DATA_STATE,
    dimensions: [AGGREGATE_DIMENSIONS],
    endDate: input.end,
    rowLimit: SEARCH_ANALYTICS_ROW_LIMIT,
    scope: "generativeAi",
    startDate: start,
    type: searchType,
  });
  const fetchedAt = new Date();
  const durationMs = Date.now() - startedAt;

  const days = envelope.rows.flatMap((row) => {
    const date = validDateKey(row.keys[0]?.trim());
    if (!date || date < start || date > input.end) return [];
    return [
      {
        clicks: numberValue(row.clicks),
        ctr: numberValue(row.ctr),
        date,
        impressions: numberValue(row.impressions),
      },
    ];
  });

  const scope = {
    projectId: input.projectId,
    property: input.property,
    searchType,
  };
  const coveredDates = enumerateDates(start, input.end);

  input.signal?.throwIfAborted();
  await prisma.$transaction(
    async (tx) => {
      await lockAiPartition(tx, scope, null);
      await tx.searchAnalyticsAiDaily.deleteMany({
        where: {
          ...scope,
          date: { gte: dateFromKey(start), lte: dateFromKey(input.end) },
        },
      });
      for (const part of chunk(days, AGGREGATE_CHUNK_SIZE)) {
        await tx.searchAnalyticsAiDaily.createMany({
          data: part.map((day) => ({
            ...scope,
            clicks: day.clicks,
            ctr: day.ctr,
            date: dateFromKey(day.date),
            fetchedAt,
            impressions: day.impressions,
          })),
          skipDuplicates: true,
        });
      }
      for (const datePart of chunk(coveredDates, AGGREGATE_CHUNK_SIZE)) {
        const dateValues = datePart.map((day) => dateFromKey(day));
        await tx.searchAnalyticsSyncPartition.deleteMany({
          where: {
            ...scope,
            dataState: AGGREGATE_DATA_STATE,
            date: { in: dateValues },
            dimensions: AGGREGATE_DIMENSIONS,
            source: SEARCH_INSIGHTS_AI_SOURCE,
          },
        });
        await tx.searchAnalyticsSyncPartition.createMany({
          data: datePart.map((day) => ({
            ...scope,
            capHit: false,
            dataState: AGGREGATE_DATA_STATE,
            date: dateFromKey(day),
            dimensions: AGGREGATE_DIMENSIONS,
            durationMs,
            fetchedAt,
            pages: 1,
            requestedRows: 1,
            returnedRows: 1,
            source: SEARCH_INSIGHTS_AI_SOURCE,
          })),
          skipDuplicates: true,
        });
      }
      if (requestAttemptId) {
        await tx.searchAnalyticsRequestUsage.update({
          data: { persistedAt: fetchedAt },
          where: { id: requestAttemptId },
        });
      }
    },
    { timeout: AGGREGATE_TRANSACTION_TIMEOUT_MS },
  );

  noteAnalyticsRowsStored(days.length);
  const firstDataDate = days
    .filter((day) => day.impressions > 0)
    .map((day) => day.date)
    .sort()
    .at(0);
  return firstDataDate
    ? { firstDataDate, kind: "data_found", returnedDays: days.length }
    : { kind: "no_data", returnedDays: days.length };
}
