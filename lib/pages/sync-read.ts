import "server-only";

import { prisma } from "@/lib/db/prisma";
import { GSC_CREATOR_PROFILE_PREFIX } from "@/lib/providers/analytics/gsc-property";
import { SEARCH_INSIGHTS_SEARCH_TYPE } from "@/lib/search-insights/constants";
import { MAX_PROJECT_PAGES_PER_SYNC } from "./observations";

const READ_LIMIT = MAX_PROJECT_PAGES_PER_SYNC + 1;

export type PageSyncReads = {
  backlinkTargets: { firstSeenAt: Date; lastSeenAt: Date; url: string }[];
  citations: { firstSeenAt: Date; lastSeenAt: Date; url: string }[];
  domainOverviewSnapshots: {
    fetchedAt: Date;
    relevantPages: unknown;
    scope: string;
    target: string;
  }[];
  keywords: {
    checkedAt: Date | null;
    createdAt: Date;
    expectedUrl: string | null;
    rankingUrl?: string | null;
    targetUrl: string | null;
  }[];
  manual: { detail: unknown; firstSeenAt: Date; lastSeenAt: Date; path: string }[];
  presences: { createdAt: Date; lastListedAt: Date | null; url: string }[];
  searchPages: { firstSeenAt: Date; lastSeenAt: Date; page: string }[];
  siteAuditPages: { createdAt: Date; facts: unknown }[];
  siteAuditReports: { body: unknown; createdAt: Date }[];
  snapshots: { entries: unknown; fetchedAt: Date; sitemapUrl: string }[];
  truncated: boolean;
};

function capped<T>(rows: T[] | null | undefined) {
  const safeRows = Array.isArray(rows) ? rows : [];
  if (safeRows.length < READ_LIMIT) return { rows: safeRows, truncated: false };
  return { rows: safeRows.slice(0, MAX_PROJECT_PAGES_PER_SYNC), truncated: true };
}

export async function readPageSyncSources(projectId: string): Promise<PageSyncReads> {
  const [
    searchPages,
    snapshots,
    presences,
    keywords,
    citations,
    manual,
    siteAuditPages,
    siteAuditReports,
    domainOverviewSnapshots,
    backlinkTargets,
  ] = await Promise.all([
    prisma.$queryRaw<{ firstSeenAt: Date; lastSeenAt: Date; page: string }[]>`
      SELECT page, MIN(date) AS "firstSeenAt", MAX(date) AS "lastSeenAt"
      FROM (
        SELECT page, date
        FROM "search_analytics_page_daily"
        WHERE "projectId" = ${projectId}
          AND property NOT LIKE ${`${GSC_CREATOR_PROFILE_PREFIX}%`}
          AND "searchType" = ${SEARCH_INSIGHTS_SEARCH_TYPE}
          AND impressions > 0
        UNION ALL
        SELECT page, date
        FROM "search_analytics_ai_page_daily"
        WHERE "projectId" = ${projectId}
          AND property NOT LIKE ${`${GSC_CREATOR_PROFILE_PREFIX}%`}
          AND "searchType" = ${SEARCH_INSIGHTS_SEARCH_TYPE}
          AND impressions > 0
      ) observations
      GROUP BY page
      ORDER BY page ASC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<{ entries: unknown; fetchedAt: Date; sitemapUrl: string }[]>`
      SELECT DISTINCT ON ("sitemapUrl") "sitemapUrl", entries, "fetchedAt"
      FROM "sitemap_snapshots"
      WHERE "projectId" = ${projectId}
      ORDER BY "sitemapUrl", "fetchedAt" DESC
    `,
    prisma.$queryRaw<{ createdAt: Date; lastListedAt: Date | null; url: string }[]>`
      SELECT url, "lastListedAt", "createdAt"
      FROM "url_presences"
      WHERE "projectId" = ${projectId} AND source = 'sitemap'
      ORDER BY url ASC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<
      {
        checkedAt: Date | null;
        createdAt: Date;
        expectedUrl: string | null;
        rankingUrl: string | null;
        targetUrl: string | null;
      }[]
    >`
      SELECT k."targetUrl", k."createdAt", latest."expectedUrlAtCheck" AS "expectedUrl",
        latest."rankingUrl", latest."checkedAt"
      FROM "keywords" k
      LEFT JOIN LATERAL (
        SELECT rc."expectedUrlAtCheck", rc."rankingUrl", rc."checkedAt"
        FROM "rank_checks" rc
        WHERE rc."keywordId" = k.id AND rc.status = 'completed'
        ORDER BY rc."checkedAt" DESC, rc.id DESC
        LIMIT 1
      ) latest ON true
      WHERE k."projectId" = ${projectId}
        AND k."archivedAt" IS NULL
        AND (
          k."targetUrl" IS NOT NULL
          OR latest."expectedUrlAtCheck" IS NOT NULL
          OR latest."rankingUrl" IS NOT NULL
        )
      ORDER BY k.id ASC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<{ firstSeenAt: Date; lastSeenAt: Date; url: string }[]>`
      SELECT c.url,
        MIN(COALESCE(s."finishedAt", s."createdAt")) AS "firstSeenAt",
        MAX(COALESCE(s."finishedAt", s."createdAt")) AS "lastSeenAt"
      FROM "ai_tracking_citations" c
      JOIN "ai_tracking_samples" s ON s.id = c."sampleId"
      WHERE s."projectId" = ${projectId}
      GROUP BY c.url
      ORDER BY c.url ASC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<{ detail: unknown; firstSeenAt: Date; lastSeenAt: Date; path: string }[]>`
      SELECT p.path, s."firstSeenAt", s."lastSeenAt", s.detail
      FROM "project_page_sources" s
      JOIN "project_pages" p ON p.id = s."pageId"
      WHERE p."projectId" = ${projectId} AND s.source = 'manual'
    `,
    prisma.$queryRaw<{ createdAt: Date; facts: unknown }[]>`
      SELECT sap.facts, COALESCE(sar."completedAt", sap."createdAt") AS "createdAt"
      FROM "site_audit_pages" sap
      JOIN (
        SELECT id, "completedAt"
        FROM "site_audit_runs"
        WHERE "projectId" = ${projectId}
          AND ("pagesCrawled" > 0 OR state IN ('completed', 'partial'))
        ORDER BY COALESCE("completedAt", "createdAt") DESC, "createdAt" DESC
        LIMIT 1
      ) sar ON sar.id = sap."runId"
      ORDER BY sap.ordinal ASC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<{ body: unknown; createdAt: Date }[]>`
      SELECT body, "createdAt"
      FROM "agent_reports"
      WHERE "projectId" = ${projectId} AND kind = 'site_audit'
      ORDER BY "createdAt" DESC
      LIMIT 1
    `,
    prisma.$queryRaw<{ fetchedAt: Date; relevantPages: unknown; scope: string; target: string }[]>`
      SELECT latest.target, latest.scope, latest."relevantPages", latest."fetchedAt"
      FROM (
        SELECT DISTINCT ON (target, scope, "locationCode", "languageCode")
          target, scope, "relevantPages", "fetchedAt"
        FROM "domain_overview_snapshots"
        WHERE "projectId" = ${projectId} AND "relevantPages" IS NOT NULL
        ORDER BY target, scope, "locationCode", "languageCode", "fetchedAt" DESC
      ) latest
      ORDER BY latest."fetchedAt" DESC
      LIMIT ${READ_LIMIT}
    `,
    prisma.$queryRaw<{ firstSeenAt: Date; lastSeenAt: Date; url: string }[]>`
      WITH latest_backlinks AS (
        SELECT DISTINCT ON (target, "targetScope", "includeSubdomains")
          id, target, "targetScope", "fetchedAt"
        FROM "backlink_snapshots"
        WHERE "projectId" = ${projectId}
        ORDER BY target, "targetScope", "includeSubdomains", "fetchedAt" DESC
      )
      SELECT url,
        MIN("firstSeenAt") AS "firstSeenAt",
        MAX("lastSeenAt") AS "lastSeenAt"
      FROM (
        SELECT br."targetUrl" AS url,
          COALESCE(br."firstSeen", lb."fetchedAt") AS "firstSeenAt",
          lb."fetchedAt" AS "lastSeenAt"
        FROM "backlink_rows" br
        JOIN latest_backlinks lb ON lb.id = br."snapshotId"
        WHERE br."targetUrl" <> ''
        UNION ALL
        SELECT lb.target AS url,
          lb."fetchedAt" AS "firstSeenAt",
          lb."fetchedAt" AS "lastSeenAt"
        FROM latest_backlinks lb
        WHERE lb."targetScope" = 'page' AND lb.target <> ''
      ) backlink_urls
      GROUP BY url
      ORDER BY MAX("lastSeenAt") DESC, url ASC
      LIMIT ${READ_LIMIT}
    `,
  ]);

  const search = capped(searchPages);
  const presence = capped(presences);
  const keyword = capped(keywords);
  const citation = capped(citations);
  const siteAuditPage = capped(siteAuditPages);
  const domainOverviewSnapshot = capped(domainOverviewSnapshots);
  const backlinkTarget = capped(backlinkTargets);
  return {
    backlinkTargets: backlinkTarget.rows,
    citations: citation.rows,
    domainOverviewSnapshots: domainOverviewSnapshot.rows,
    keywords: keyword.rows,
    manual: Array.isArray(manual) ? manual : [],
    presences: presence.rows,
    searchPages: search.rows,
    siteAuditPages: siteAuditPage.rows,
    siteAuditReports: Array.isArray(siteAuditReports) ? siteAuditReports : [],
    snapshots: Array.isArray(snapshots) ? snapshots : [],
    truncated:
      search.truncated ||
      presence.truncated ||
      keyword.truncated ||
      citation.truncated ||
      siteAuditPage.truncated ||
      domainOverviewSnapshot.truncated ||
      backlinkTarget.truncated,
  };
}
