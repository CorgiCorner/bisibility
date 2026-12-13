import "server-only";

import { AI_SEARCH_ALERT_MAX_ITEMS, type AiSearchAlertPage } from "@/lib/alerts/ai-search-evidence";
import { type AiSearchRuleParams, aiSearchVolumeMetric } from "@/lib/alerts/ai-search-rule-params";
import { Prisma } from "@/lib/generated/prisma/client";
import { addDays, type DateWindow, dateFromKey } from "@/lib/search-insights/dates";
import type { AiSearchScope } from "./ai-search";

export type AiSearchAlertMatch = AiSearchAlertPage & { earlierVolume: number; changeRatio: number };

type MatchingPages = {
  pages: AiSearchAlertMatch[];
  matchingItemCount: number;
  hadCandidates: boolean;
};

export type AiSearchAlertWindows = { current: DateWindow; previous: DateWindow };

function pageValues(metric: AiSearchRuleParams["metric"]) {
  switch (metric) {
    case "clicks":
      return { earlier: Prisma.sql`"earlierClicks"`, later: Prisma.sql`"laterClicks"` };
    case "impressions":
      return { earlier: Prisma.sql`"earlierImpressions"`, later: Prisma.sql`"laterImpressions"` };
    case "ctr":
      return {
        earlier: Prisma.sql`"earlierClicks"::numeric / NULLIF("earlierImpressions", 0)`,
        later: Prisma.sql`"laterClicks"::numeric / NULLIF("laterImpressions", 0)`,
      };
  }
}

/** Only qualifying pages cross the database boundary, even with a zero volume floor. */
export async function readAiSearchAlertPages(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  scope: AiSearchScope,
  window: AiSearchAlertWindows,
  params: AiSearchRuleParams,
  ruleId: string,
): Promise<MatchingPages> {
  const { earlier, later } = pageValues(params.metric);
  const volume =
    aiSearchVolumeMetric(params.metric) === "clicks"
      ? Prisma.sql`"earlierClicks"`
      : Prisma.sql`"earlierImpressions"`;
  // Cross multiplication compares CTR exactly at the threshold; a zero denominator is undefined.
  const isCtr = params.metric === "ctr";
  const before = isCtr ? Prisma.sql`"earlierClicks"::numeric * "laterImpressions"` : earlier;
  const after = isCtr ? Prisma.sql`"laterClicks"::numeric * "earlierImpressions"` : later;
  const delta =
    params.direction === "drop"
      ? Prisma.sql`(${before} - ${after})`
      : Prisma.sql`(${after} - ${before})`;
  const severity =
    params.direction === "drop"
      ? Prisma.sql`(${earlier} - ${later})`
      : Prisma.sql`(${later} - ${earlier})`;
  const currentStart = dateFromKey(window.current.start);
  const rows = await db.$queryRaw<
    {
      earlier: number | null;
      later: number | null;
      earlierVolume: bigint | number | null;
      matchingItemCount: bigint | null;
      page: string | null;
      hadCandidates: boolean;
    }[]
  >(Prisma.sql`
    WITH pages AS (
      SELECT MIN("page") AS "page",
        COALESCE(SUM("clicks") FILTER (WHERE "date" < ${currentStart}), 0) AS "earlierClicks",
        COALESCE(SUM("clicks") FILTER (WHERE "date" >= ${currentStart}), 0) AS "laterClicks",
        COALESCE(SUM("impressions") FILTER (WHERE "date" < ${currentStart}), 0) AS "earlierImpressions",
        COALESCE(SUM("impressions") FILTER (WHERE "date" >= ${currentStart}), 0) AS "laterImpressions"
      FROM "search_analytics_ai_page_daily"
      WHERE "projectId" = ${scope.projectId}
        AND "property" = ${scope.property}
        AND "searchType" = ${scope.searchType}
        AND "date" BETWEEN ${dateFromKey(window.previous.start)} AND ${dateFromKey(window.current.end)}
      GROUP BY "keyHash"
    ), candidates AS MATERIALIZED (
      SELECT "page", ${earlier}::double precision AS "earlier",
        ${later}::double precision AS "later", ${volume} AS "earlierVolume",
        ${severity} AS severity,
        encode(sha256(convert_to("page", 'UTF8')), 'hex')::char(64) AS "itemKeyHash"
      FROM pages
      WHERE ${volume} >= ${params.minVolume}
        AND ${before} > 0
        ${isCtr ? Prisma.sql`AND "earlierImpressions" > 0 AND "laterImpressions" > 0` : Prisma.empty}
        AND 100 * ${delta} >= ${before} * ${params.changePct}
    ), cooled AS MATERIALIZED (
      SELECT item."itemKeyHash", item."itemKey"
      FROM "triggered_alerts" event
      JOIN "triggered_alert_items" item ON item."triggeredAlertId" = event.id
      WHERE event."ruleId" = ${ruleId}
        AND event."subjectKind" <> 'keyword'
        AND event."subjectKind" = 'search_property'
        AND event."subjectKey" = ${scope.property}
        AND event."subjectScope" = ${scope.searchType}
        AND event."occurrenceKey" > ${addDays(window.current.end, -params.windowDays)}
        AND event."occurrenceKey" < ${window.current.end}
        AND event."evidenceMetric" = ${params.metric}::"AlertMetric"
        AND event."evidenceDirection" = ${params.direction}::"AlertDirection"
        AND item."ruleId" = ${ruleId}
        AND item."subjectScope" = ${scope.searchType}
    ), eligible AS (
      SELECT "page", "earlier", "later", "earlierVolume", severity,
        COUNT(*) OVER () AS "matchingItemCount"
      FROM candidates
      WHERE NOT EXISTS (
        SELECT 1 FROM cooled
        WHERE cooled."itemKeyHash" = candidates."itemKeyHash"
          AND cooled."itemKey" = candidates.page
      )
      ORDER BY severity DESC, "earlierVolume" DESC, page ASC
      LIMIT ${AI_SEARCH_ALERT_MAX_ITEMS}
    )
    SELECT eligible.*, metadata."hadCandidates"
    FROM (SELECT EXISTS (SELECT 1 FROM candidates) AS "hadCandidates") metadata
    LEFT JOIN eligible ON true
    ORDER BY severity DESC, "earlierVolume" DESC, page ASC
  `);
  return {
    hadCandidates: rows[0]?.hadCandidates ?? false,
    matchingItemCount: Number(rows[0]?.matchingItemCount ?? 0),
    pages: rows.flatMap(({ earlier, later, earlierVolume, page }) =>
      page === null || earlier === null || later === null || earlierVolume === null
        ? []
        : [
            {
              earlier,
              later,
              earlierVolume: Number(earlierVolume),
              page,
              changeRatio: (later - earlier) / earlier,
            },
          ],
    ),
  };
}
