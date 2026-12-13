import "server-only";

import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { SEARCH_INSIGHTS_SEARCH_TYPE } from "@/lib/search-insights/constants";
import type { DateWindow } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";

export async function readAiSearchPageWebShares(
  scope: { projectId: string; property: string },
  window: DateWindow,
  pages: readonly { page: string }[],
  coveredDates: ReadonlySet<string>,
) {
  const shares = new Map<string, number>();
  const dates = [...coveredDates].filter((date) => date >= window.start && date <= window.end);
  if (!pages.length || !dates.length) return shares;
  const hashes = pages.map(({ page }) => dimensionKeyHash([page]));
  // Start with Web rows on covered AI dates so a missing AI row contributes zero clicks.
  const rows = await prisma.$queryRaw<
    { aiClicks: bigint; page: string; webClicks: bigint }[]
  >(Prisma.sql`
    SELECT MIN(web.page) AS page, COALESCE(SUM(ai.clicks), 0) AS "aiClicks", SUM(web.clicks) AS "webClicks"
    FROM "search_analytics_page_daily" AS web
    LEFT JOIN "search_analytics_ai_page_daily" AS ai USING ("projectId", property, "searchType", "keyHash", date)
    WHERE web."projectId" = ${scope.projectId}
      AND web.property = ${scope.property}
      AND web."searchType" = ${SEARCH_INSIGHTS_SEARCH_TYPE}
      AND web."keyHash" = ANY(${hashes}::text[])
      AND web.date = ANY(${dates}::date[])
    GROUP BY web."keyHash"
    HAVING SUM(web.clicks) > 0
  `);
  for (const { aiClicks, page, webClicks } of rows) {
    shares.set(page, Math.min(1, Number(aiClicks) / Number(webClicks)));
  }
  return shares;
}
