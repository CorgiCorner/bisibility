import "server-only";

import type {
  AiVisibilitySearchConsoleContext,
  GoogleAiSearchMetrics,
} from "@/lib/ai-tracking/search-console-context";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { gscWebsiteProperty } from "@/lib/providers/analytics/gsc-property";
import { GSC_GEN_AI_HISTORY_START } from "@/lib/search-insights/constants";
import { addDays, dateFromKey, pacificToday } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import {
  readAiSearchCoveredDates,
  readAiSearchDays,
  readWebDays,
} from "@/lib/search-insights/queries/ai-search";
import {
  aiSearchPerDay,
  shareOfWebClicks,
  totalsOf,
} from "@/lib/search-insights/queries/ai-search-model";
import { searchInsightsProperty } from "@/lib/search-insights/queries/context-model";
import { resolveSearchInsightsConnection } from "@/lib/search-insights/sync/credentials";

type PeriodInput = { from: Date | null; now: Date; projectId: string };

function searchConsoleWindow({ from, now }: PeriodInput) {
  const start = from ? pacificToday(from) : GSC_GEN_AI_HISTORY_START;
  return {
    end: addDays(pacificToday(now), -1),
    start: start < GSC_GEN_AI_HISTORY_START ? GSC_GEN_AI_HISTORY_START : start,
  };
}

export async function readAiVisibilitySearchConsole(
  input: PeriodInput,
): Promise<AiVisibilitySearchConsoleContext> {
  const connection = await resolveSearchInsightsConnection(input.projectId);
  const property = gscWebsiteProperty(connection?.property);
  if (!property) return { status: "not_connected" };

  const scope = {
    projectId: input.projectId,
    property,
    searchType: "web" as const,
  };
  const window = searchConsoleWindow(input);
  const propertyLabel = searchInsightsProperty(property).displayName;
  if (window.end < window.start) return { propertyLabel, status: "waiting" };
  const covered = await readAiSearchCoveredDates(scope, window);
  if (covered.aggregate.size === 0) return { propertyLabel, status: "waiting", window };

  const [aiDays, webDays] = await Promise.all([
    readAiSearchDays(scope, window),
    readWebDays(scope, window),
  ]);
  const days = aiSearchPerDay(window, aiDays, covered.aggregate).flatMap(
    ({ clicks, dateKey, impressions }) =>
      clicks === null || impressions === null ? [] : [{ clicks, dateKey, impressions }],
  );
  return {
    ...totalsOf(days),
    propertyLabel,
    shareOfWebClicks: shareOfWebClicks(days, webDays),
    status: "ready",
    window,
  };
}

export async function readAiVisibilitySearchConsolePages(
  input: PeriodInput,
  ownedUrls: readonly string[],
) {
  const byPage = new Map<string, GoogleAiSearchMetrics>();
  const connection = await resolveSearchInsightsConnection(input.projectId);
  const property = gscWebsiteProperty(connection?.property);
  const window = searchConsoleWindow(input);
  if (!property || ownedUrls.length === 0 || window.end < window.start) {
    return { connected: property !== null, byPage };
  }

  // Search Console stores exact URL keys. Keep subdomains and URL variants distinct in Sources.
  const keyHashes = ownedUrls.map((url) => dimensionKeyHash([url]));
  const rows = await prisma.$queryRaw<
    { page: string; clicks: bigint; impressions: bigint }[]
  >(Prisma.sql`
    SELECT page, SUM(clicks) AS clicks, SUM(impressions) AS impressions
    FROM "search_analytics_ai_page_daily"
    WHERE "projectId" = ${input.projectId}
      AND property = ${property}
      AND "searchType" = 'web'
      AND date >= ${dateFromKey(window.start)}::date
      AND date <= ${dateFromKey(window.end)}::date
      AND "keyHash" = ANY(${keyHashes}::text[])
    GROUP BY page
  `);
  for (const { page, clicks, impressions } of rows) {
    byPage.set(page, { clicks: Number(clicks), impressions: Number(impressions) });
  }
  return { connected: true, byPage };
}
