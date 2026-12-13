import { Prisma } from "@/lib/generated/prisma/client";
import type { SearchPageScope } from "./list-ai-sql";
import { canonicalPagePathSql } from "./page-path";
import { sitemapListedSql } from "./sitemap-sql";
import type { ProjectPageCwvFilter, ProjectPageSourceKind } from "./types";

type SessionsInput = {
  from: Date;
  ga4Property: string | null;
  host: string;
  projectId: string;
  sessions: "ga4" | "none" | "plausible";
  to: Date;
};

function cwvStatus(filter: ProjectPageCwvFilter) {
  if (filter === "pass") return "good";
  if (filter === "needs_work") return "needs_improvement";
  if (filter === "poor") return "poor";
  return null;
}

export function vitalsPredicate(filter: ProjectPageCwvFilter | undefined, column: Prisma.Sql) {
  if (!filter) return Prisma.sql`TRUE`;
  const status = cwvStatus(filter);
  if (!status) return Prisma.sql`${column} IS NULL`;
  return Prisma.sql`${column}::text = ${status}`;
}

export function sessionsCte(input: SessionsInput) {
  if (input.sessions === "ga4" && input.ga4Property) {
    return Prisma.sql`sessions AS (
      SELECT path, SUM(sessions)::int AS value
      FROM (
        SELECT ${canonicalPagePathSql(Prisma.sql`daily.path`, input.host)} AS path, daily.sessions
        FROM "organic_sessions_page_daily" daily
        WHERE daily."projectId" = ${input.projectId}
          AND daily.property = ${input.ga4Property}
          AND daily.date >= ${input.from}::date
          AND daily.date <= ${input.to}::date
      ) raw
      WHERE path IS NOT NULL
      GROUP BY path
    )`;
  }
  if (input.sessions === "plausible") {
    return Prisma.sql`sessions AS (
      SELECT canonical AS path, sessions AS value
      FROM (
        SELECT DISTINCT ON (snapshot.path)
          snapshot.path,
          snapshot.sessions,
          ${canonicalPagePathSql(Prisma.sql`snapshot.path`, input.host)} AS canonical
        FROM "page_traffic_snapshots" snapshot
        WHERE snapshot."projectId" = ${input.projectId}
          AND snapshot.provider = 'plausible'
          AND snapshot."windowDays" = 28
        ORDER BY snapshot.path, snapshot.date DESC
      ) raw
      WHERE canonical IS NOT NULL
    )`;
  }
  return Prisma.sql`sessions AS (SELECT NULL::text AS path, NULL::int AS value WHERE false)`;
}

export function sitemapPredicate(
  state: "listed" | "not_listed" | undefined,
  listed = sitemapListedSql(),
) {
  if (state === "listed") return Prisma.sql`${listed} IS TRUE`;
  if (state === "not_listed")
    return Prisma.sql`((SELECT complete FROM sitemap_coverage) AND ${listed} IS FALSE)`;
  return Prisma.sql`TRUE`;
}

export function searchFilter(search: string | undefined) {
  const value = search?.trim();
  if (!value) return Prisma.sql`TRUE`;
  const pattern = `%${value.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  return Prisma.sql`page.path ILIKE ${pattern} ESCAPE '\\'`;
}

export function sourceFilter(source: ProjectPageSourceKind | undefined) {
  if (!source) return Prisma.empty;
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM "project_page_sources" source_filter
    WHERE source_filter."pageId" = page.id
      AND source_filter.source = ${source}::"ProjectPageSourceKind"
  )`;
}

export function tagFilter(tagId: string | undefined) {
  if (!tagId) return Prisma.empty;
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM "page_tags" page_tag
    JOIN "tags" tag_row ON tag_row.id = page_tag."tagId"
    WHERE page_tag."pageId" = page.id
      AND (tag_row.id = ${tagId} OR tag_row."publicId" = ${tagId})
  )`;
}

export function gscCte(input: SearchPageScope) {
  if (!input.gscProperty) {
    return Prisma.sql`gsc AS (
      SELECT NULL::text AS path, NULL::int AS clicks, NULL::int AS impressions, NULL::float8 AS position
      WHERE false
    )`;
  }
  return Prisma.sql`gsc AS (
    SELECT path,
      SUM(clicks)::int AS clicks,
      SUM(impressions)::int AS impressions,
      SUM(position * impressions) / NULLIF(SUM(impressions), 0) AS position
    FROM (
      SELECT ${canonicalPagePathSql(Prisma.sql`daily.page`, input.host)} AS path,
        daily.clicks, daily.impressions, daily.position
      FROM "search_analytics_page_daily" daily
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
