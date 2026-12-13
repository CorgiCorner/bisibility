import { Prisma } from "@/lib/generated/prisma/client";
import { AI_SIGNAL_RULES } from "@/lib/search-insights/queries/ai-search-model";
import { canonicalPagePathSql } from "./page-path";
import type { ProjectPageAiFilter } from "./types";

export type SearchPageScope = {
  from: Date;
  gscProperty: string | null;
  host: string;
  projectId: string;
  to: Date;
};

// The Pages quick filter uses the prototype's fixed 1.5% CTR cutoff.
export const AI_PAGE_LOW_CTR = 0.015;

export const aiPageSortExpressions = {
  aiClicks: Prisma.sql`filtered."aiClicks"`,
  aiCtr: Prisma.sql`filtered."aiCtr"`,
  aiImpressions: Prisma.sql`filtered."aiImpressions"`,
};

export function aiPageCte(input: SearchPageScope) {
  if (!input.gscProperty) {
    return Prisma.sql`gsc_ai AS (
      SELECT NULL::text AS path, NULL::float8 AS clicks, NULL::float8 AS impressions,
        NULL::float8 AS ctr WHERE false
    )`;
  }

  return Prisma.sql`gsc_ai AS (
    SELECT path, SUM(clicks)::float8 AS clicks, SUM(impressions)::float8 AS impressions,
      SUM(clicks)::float8 / NULLIF(SUM(impressions), 0) AS ctr
    FROM (
      SELECT ${canonicalPagePathSql(Prisma.sql`daily.page`, input.host)} AS path,
        daily.clicks, daily.impressions
      FROM "search_analytics_ai_page_daily" daily
      WHERE daily."projectId" = ${input.projectId}
        AND daily.property = ${input.gscProperty}
        AND daily."searchType" = 'web'
        AND daily.date >= ${input.from}::date
        AND daily.date <= ${input.to}::date
    ) raw
    WHERE path IS NOT NULL
    GROUP BY path
  )`;
}

export function aiPagePredicate(filter: ProjectPageAiFilter | undefined) {
  switch (filter) {
    case "cited_with_clicks":
      return Prisma.sql`citations.citations > 0 AND gsc_ai.clicks > 0`;
    case "high_impressions_low_ctr":
      return Prisma.sql`gsc_ai.impressions >= ${AI_SIGNAL_RULES.lowCtrMinImpressions}
        AND gsc_ai.ctr < ${AI_PAGE_LOW_CTR}`;
    default:
      return Prisma.sql`TRUE`;
  }
}
