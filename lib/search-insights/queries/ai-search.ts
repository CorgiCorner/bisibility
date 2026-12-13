import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { isSettledAiPageDay } from "@/lib/search-insights/ai-page-settlement";
import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_INSIGHTS_AI_SOURCE,
  SEARCH_INSIGHTS_SEARCH_TYPE,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import { type DateWindow, dateFromKey, dateKey, diffDays } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import {
  AI_SIGNAL_RULES,
  type AiSearchDay,
  type AiSearchPageRow,
  type AiSearchTotals,
  type AiSearchWindow,
  aiSearchPageRows,
  aiSearchPerDay,
  aiSearchWindow,
  percentChange,
  shareOfWebClicks,
  shareOfWebMetric,
  totalsOf,
} from "./ai-search-model";
import { readAiSearchPageWebShares } from "./ai-search-page-share";

export const AI_SEARCH_PAGE_ROWS = 200;

export type AiSearchCoverage = {
  /** Newest day with a stored aggregate partition, or null before the first sync. */
  aggregateThrough: string | null;
  /** Newest day with a stored page partition. Pages can trail the aggregate. */
  pagesThrough: string | null;
};

export type AiSearchOverview =
  | { coverage: AiSearchCoverage; status: "waiting" }
  | {
      coverage: AiSearchCoverage;
      pages: AiSearchPageRow[];
      pagesReady: boolean;
      perDay: AiSearchDay[];
      previousTotals: AiSearchTotals | null;
      shareOfWebClicks: number | null;
      shareOfWebImpressions: number | null;
      status: "ready";
      totals: AiSearchTotals;
      window: AiSearchWindow;
    };

export type AiSearchScope = {
  projectId: string;
  property: string;
  searchType: SearchInsightsAiSearchType;
};

function windowWhere(scope: AiSearchScope, window: DateWindow) {
  return {
    date: { gte: dateFromKey(window.start), lte: dateFromKey(window.end) },
    projectId: scope.projectId,
    property: scope.property,
    searchType: scope.searchType,
  };
}

export async function readAiSearchCoverage(scope: AiSearchScope): Promise<AiSearchCoverage> {
  const rows = await prisma.searchAnalyticsSyncPartition.groupBy({
    _max: { date: true },
    by: ["dimensions"],
    where: {
      dataState: "final",
      date: { gte: dateFromKey(GSC_GEN_AI_HISTORY_START) },
      dimensions: { in: ["date", "page"] },
      projectId: scope.projectId,
      property: scope.property,
      searchType: scope.searchType,
      source: SEARCH_INSIGHTS_AI_SOURCE,
    },
  });
  const newest = (dimensions: string) => {
    const date = rows.find((row) => row.dimensions === dimensions)?._max.date;
    return date ? dateKey(date) : null;
  };
  return { aggregateThrough: newest("date"), pagesThrough: newest("page") };
}

export async function readAiSearchDays(scope: AiSearchScope, window: DateWindow) {
  const rows = await prisma.searchAnalyticsAiDaily.findMany({
    orderBy: { date: "asc" },
    select: { clicks: true, date: true, impressions: true },
    where: windowWhere(scope, window),
  });
  return rows.map((row) => ({
    clicks: row.clicks,
    dateKey: dateKey(row.date),
    impressions: row.impressions,
  }));
}

export async function readWebDays(scope: AiSearchScope, window: DateWindow) {
  const rows = await prisma.searchAnalyticsDaily.findMany({
    select: { clicks: true, date: true, impressions: true },
    where: { ...windowWhere(scope, window), searchType: SEARCH_INSIGHTS_SEARCH_TYPE },
  });
  return rows.map(({ date, ...row }) => ({ ...row, dateKey: dateKey(date) }));
}

export async function readAiSearchCoveredDates(
  scope: AiSearchScope,
  window: DateWindow,
  settledPageStore?: Pick<Prisma.TransactionClient, "searchAnalyticsSyncPartition">,
) {
  const rows = await (settledPageStore ?? prisma).searchAnalyticsSyncPartition.findMany({
    select: { date: true, dimensions: true, ...(settledPageStore ? { fetchedAt: true } : {}) },
    where: {
      ...windowWhere(scope, window),
      dataState: "final",
      ...(settledPageStore
        ? { capHit: false, dimensions: "page" }
        : { dimensions: { in: ["date", "page"] } }),
      source: SEARCH_INSIGHTS_AI_SOURCE,
    },
  });
  return {
    aggregate: new Set(
      rows.filter((row) => row.dimensions === "date").map((row) => dateKey(row.date)),
    ),
    pages: new Set(
      rows
        .filter(
          (row) =>
            row.dimensions === "page" &&
            (!settledPageStore || isSettledAiPageDay(dateKey(row.date), row.fetchedAt)),
        )
        .map((row) => dateKey(row.date)),
    ),
  };
}

export function coversAiSearchWindow(dates: ReadonlySet<string>, window: DateWindow) {
  const count = [...dates].filter((date) => date >= window.start && date <= window.end).length;
  return count === diffDays(window.start, window.end) + 1;
}

type PageAggregateRow = {
  clicks: bigint | number;
  impressions: bigint | number;
  page: string;
  previousClicks: bigint | number;
};

/**
 * Pages are aggregated per key hash before anything else touches them, so one URL is one row
 * however many days it appeared on, and the previous window's clicks ride along for signals.
 */
export async function readAiSearchPages(
  scope: AiSearchScope,
  window: AiSearchWindow,
  limit = AI_SEARCH_PAGE_ROWS,
  offset = 0,
  order: "clicks" | "rising" = "clicks",
) {
  const start = window.previous?.start ?? window.current.start;
  const currentStart = dateFromKey(window.current.start);
  const ranking =
    order === "rising"
      ? Prisma.sql`WHERE "previousClicks" > 0
        AND "clicks" >= ${AI_SIGNAL_RULES.risingMinClicks}
        AND "clicks" >= "previousClicks" * ${AI_SIGNAL_RULES.risingRatio}
      ORDER BY "clicks"::float8 / NULLIF("previousClicks", 0) DESC, "clicks" DESC, "page" ASC`
      : Prisma.sql`ORDER BY "clicks" DESC, "impressions" DESC, "page" ASC`;
  const rows = await prisma.$queryRaw<PageAggregateRow[]>(Prisma.sql`
    WITH pages AS (
    SELECT
      MIN("page") AS "page",
      COALESCE(SUM("clicks") FILTER (WHERE "date" >= ${currentStart}), 0) AS "clicks",
      COALESCE(SUM("impressions") FILTER (WHERE "date" >= ${currentStart}), 0) AS "impressions",
      COALESCE(SUM("clicks") FILTER (WHERE "date" < ${currentStart}), 0) AS "previousClicks"
    FROM "search_analytics_ai_page_daily"
    WHERE "projectId" = ${scope.projectId}
      AND "property" = ${scope.property}
      AND "searchType" = ${scope.searchType}
      AND "date" >= ${dateFromKey(start)}
      AND "date" <= ${dateFromKey(window.current.end)}
    GROUP BY "keyHash"
    )
    SELECT * FROM pages
    ${ranking}
    LIMIT ${limit} OFFSET ${offset}
  `);
  return rows.map((row) => ({
    clicks: Number(row.clicks),
    impressions: Number(row.impressions),
    page: row.page,
    previousClicks: Number(row.previousClicks),
  }));
}

/**
 * One page's stored AI Search days for the drawer, addressed by the indexed key hash.
 */
export async function readAiSearchPageDays(input: {
  page: string;
  projectId: string;
  property: string;
  searchType?: SearchInsightsAiSearchType;
  window: DateWindow;
}) {
  const rows = await prisma.searchAnalyticsAiPageDaily.findMany({
    select: { clicks: true, date: true, impressions: true },
    where: {
      ...windowWhere(
        {
          projectId: input.projectId,
          property: input.property,
          searchType: input.searchType ?? "web",
        },
        input.window,
      ),
      keyHash: dimensionKeyHash([input.page]),
    },
  });
  return rows.map((row) => ({
    clicks: row.clicks,
    dateKey: dateKey(row.date),
    impressions: row.impressions,
  }));
}

export async function getAiSearchOverview(
  scope: AiSearchScope & { days: number },
): Promise<AiSearchOverview> {
  const coverage = await readAiSearchCoverage(scope);
  if (!coverage.aggregateThrough) return { coverage, status: "waiting" };
  const window = aiSearchWindow(coverage.aggregateThrough, scope.days);
  const span = { end: window.current.end, start: window.previous?.start ?? window.current.start };
  const [days, webDays, pageRows, covered] = await Promise.all([
    readAiSearchDays(scope, span),
    scope.searchType === "web" ? readWebDays(scope, window.current) : Promise.resolve([]),
    readAiSearchPages(scope, window),
    readAiSearchCoveredDates(scope, span),
  ]);
  const perDay = aiSearchPerDay(window.current, days, covered.aggregate);
  const currentDays = perDay.flatMap(({ clicks, dateKey, impressions }) =>
    clicks === null || impressions === null ? [] : [{ clicks, dateKey, impressions }],
  );
  const totals = totalsOf(currentDays);
  const pagesReady = coversAiSearchWindow(covered.pages, window.current);
  const comparePages =
    pagesReady && window.previous !== null && coversAiSearchWindow(covered.pages, window.previous);
  const compareTotals = window.previous !== null && coversAiSearchWindow(covered.aggregate, span);
  const pageShares =
    scope.searchType === "web"
      ? await readAiSearchPageWebShares(scope, window.current, pageRows, covered.pages)
      : null;
  return {
    coverage,
    pages: aiSearchPageRows(pageRows, totals.ctr, comparePages).map((row) => ({
      ...row,
      clickChange: comparePages ? percentChange(row.clicks, row.previousClicks) : null,
      shareOfWebClicks: pageShares?.get(row.page) ?? null,
    })),
    pagesReady,
    perDay,
    previousTotals: compareTotals
      ? totalsOf(days.filter((day) => day.dateKey < window.current.start))
      : null,
    shareOfWebClicks: shareOfWebClicks(currentDays, webDays),
    shareOfWebImpressions: shareOfWebMetric(currentDays, webDays, "impressions"),
    status: "ready",
    totals,
    window,
  };
}
