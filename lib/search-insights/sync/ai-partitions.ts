import "server-only";

import { noteAnalyticsRowsStored } from "@/lib/analytics/analytics-sync-scope";
import { prisma } from "@/lib/db/prisma";
import type {
  GscRow,
  GscSearchAnalyticsSession,
} from "@/lib/providers/analytics/gsc-search-analytics";
import {
  DAILY_ROW_CEILING,
  GSC_GEN_AI_HISTORY_START,
  SEARCH_ANALYTICS_ROW_LIMIT,
  SEARCH_INSIGHTS_AI_SOURCE,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import { dateFromKey } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import { lockAiPartition } from "./ai-partition-lock";
import { assertRequestedProperty } from "./credentials";
import type { PartitionProvenance, SyncedPartition } from "./partitions";
import { accountSearchAnalyticsRequests } from "./request-usage";
import { chunk, numberValue } from "./rows";

const WRITE_CHUNK_SIZE = 1_000;
const PARTITION_TRANSACTION_TIMEOUT_MS = 120_000;

async function fetchAiPagePartition(input: {
  date: string;
  searchType: SearchInsightsAiSearchType;
  session: GscSearchAnalyticsSession;
}): Promise<{ provenance: PartitionProvenance; rows: GscRow[] }> {
  const rows: GscRow[] = [];
  let pages = 0;
  let lastPageFull = false;
  while (rows.length < DAILY_ROW_CEILING) {
    const envelope = await input.session.fetchEnvelope({
      dataState: "final",
      dimensions: ["page"],
      endDate: input.date,
      rowLimit: SEARCH_ANALYTICS_ROW_LIMIT,
      scope: "generativeAi",
      startDate: input.date,
      startRow: rows.length,
      type: input.searchType,
    });
    pages += 1;
    rows.push(...envelope.rows);
    lastPageFull = envelope.rows.length >= SEARCH_ANALYTICS_ROW_LIMIT;
    if (!lastPageFull) break;
  }
  return {
    provenance: {
      capHit: lastPageFull || rows.length >= DAILY_ROW_CEILING,
      pages,
      requestedRows: pages * SEARCH_ANALYTICS_ROW_LIMIT,
      returnedRows: rows.length,
    },
    rows,
  };
}

/**
 * Syncs one finalized day's generativeAi page partition (`dimensions: ["page"]`) into
 * `search_analytics_ai_page_daily` and records its provenance under `source = "gsc_ai"`.
 */
export async function syncAiPageDayPartition(input: {
  date: string;
  projectId: string;
  property: string;
  searchType?: SearchInsightsAiSearchType;
  session: GscSearchAnalyticsSession;
  signal?: AbortSignal;
}): Promise<SyncedPartition> {
  const searchType = input.searchType ?? "web";
  if (input.date < GSC_GEN_AI_HISTORY_START) {
    return { capHit: false, pages: 0, requestedRows: 0, returnedRows: 0, storedRows: 0 };
  }

  assertRequestedProperty(input.session.property, input.property);
  const startedAt = Date.now();
  const attemptIds: string[] = [];
  const session = accountSearchAnalyticsRequests({
    onSuccessfulAttempt: (id) => {
      attemptIds.push(id);
    },
    operation: "dimensional",
    projectId: input.projectId,
    property: input.property,
    session: input.session,
    source: SEARCH_INSIGHTS_AI_SOURCE,
  });
  const { provenance, rows } = await fetchAiPagePartition({
    date: input.date,
    searchType,
    session,
  });
  const fetchedAt = new Date();
  const durationMs = Date.now() - startedAt;

  const where = {
    date: dateFromKey(input.date),
    projectId: input.projectId,
    property: input.property,
    searchType,
  };
  const pageRows = rows.flatMap((row) => {
    const page = row.keys[0]?.trim();
    if (!page) return [];
    return [
      {
        ...where,
        clicks: numberValue(row.clicks),
        ctr: numberValue(row.ctr),
        fetchedAt,
        impressions: numberValue(row.impressions),
        keyHash: dimensionKeyHash([page]),
        page,
      },
    ];
  });

  input.signal?.throwIfAborted();
  await prisma.$transaction(
    async (tx) => {
      await lockAiPartition(tx, where, input.date);
      await tx.searchAnalyticsAiPageDaily.deleteMany({ where });
      for (const part of chunk(pageRows, WRITE_CHUNK_SIZE)) {
        await tx.searchAnalyticsAiPageDaily.createMany({ data: part, skipDuplicates: true });
      }
      await tx.searchAnalyticsSyncPartition.upsert({
        create: {
          ...where,
          capHit: provenance.capHit,
          dataState: "final",
          dimensions: "page",
          durationMs,
          fetchedAt,
          pages: provenance.pages,
          requestedRows: provenance.requestedRows,
          returnedRows: provenance.returnedRows,
          source: SEARCH_INSIGHTS_AI_SOURCE,
        },
        update: {
          capHit: provenance.capHit,
          durationMs,
          fetchedAt,
          pages: provenance.pages,
          requestedRows: provenance.requestedRows,
          returnedRows: provenance.returnedRows,
        },
        where: {
          projectId_property_source_searchType_date_dimensions_dataState: {
            ...where,
            dataState: "final",
            dimensions: "page",
            source: SEARCH_INSIGHTS_AI_SOURCE,
          },
        },
      });
      if (attemptIds.length > 0) {
        await tx.searchAnalyticsRequestUsage.updateMany({
          data: { persistedAt: fetchedAt },
          where: { id: { in: attemptIds } },
        });
      }
    },
    { timeout: PARTITION_TRANSACTION_TIMEOUT_MS },
  );

  noteAnalyticsRowsStored(pageRows.length);
  return { ...provenance, storedRows: pageRows.length };
}
