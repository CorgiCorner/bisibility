import "server-only";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  auditIssueOverviewFromPages,
  auditIssuePageEvidence,
  inlineAuditIssuePages,
  orderAuditIssueGroups,
  type SiteAuditIssueOverview,
  type SiteAuditRule,
  siteAuditIssueOverview,
  siteAuditRule,
} from "./issue-overview";
import { expiredSiteAuditDetailsAt } from "./retention";
import { pageSchema, siteAuditResultSchema } from "./schema";
import { urlHash } from "./target";

const rule = Prisma.sql`
  CASE
    WHEN issue->>'code' = 'http_error' AND (facts->>'status')::int >= 500 THEN 'http_5xx'
    WHEN issue->>'code' = 'http_error' AND facts->>'status' = '404' THEN 'http_404'
    WHEN issue->>'code' = ANY(${siteAuditRule.options}::text[]) THEN issue->>'code'
    ELSE 'other'
  END
`;

export async function collectSiteAuditIssueOverview(
  db: Prisma.TransactionClient,
  runId: string,
): Promise<SiteAuditIssueOverview> {
  const [row] = await db.$queryRaw<
    Array<{
      counts: Record<SiteAuditRule, number> | null;
      fetched: number;
      blocked: number;
      unavailable: number;
    }>
  >`
    WITH pages AS MATERIALIZED (
      SELECT ordinal, facts FROM site_audit_pages WHERE "runId" = ${runId}
    ), groups AS (
      SELECT ${rule} AS rule, COUNT(DISTINCT ordinal)::integer AS count
      FROM pages CROSS JOIN LATERAL jsonb_array_elements(facts->'issues') issue
      GROUP BY 1
    )
    SELECT (SELECT jsonb_object_agg(rule, count) FROM groups WHERE rule IS NOT NULL) AS counts,
      COUNT(*) FILTER (WHERE facts->>'status' IS NOT NULL AND facts->>'status' <> '429')::int AS fetched,
      COUNT(*) FILTER (WHERE facts->'issues' @> '[{"code":"robots_disallowed"}]')::int AS blocked,
      COUNT(*) FILTER (WHERE (facts->>'status' IS NULL OR facts->>'status' = '429')
        AND NOT facts->'issues' @> '[{"code":"robots_disallowed"}]')::int AS unavailable
    FROM pages`;
  if (!row) throw new Error("Missing site audit evidence totals.");
  const { counts, ...coverage } = row;
  return {
    ...coverage,
    groups: orderAuditIssueGroups(
      new Map(Object.entries(counts ?? {}) as [SiteAuditRule, number][]),
    ),
  };
}

function readAuditEvidenceReport(
  db: Prisma.TransactionClient,
  projectId: string,
  publicId: string,
) {
  return db.agentReport.findFirst({
    where: { projectId, publicId, kind: "site_audit" },
    select: {
      body: true,
      siteAuditRetention: true,
      siteAuditRun: { select: { id: true, state: true } },
    },
  });
}

function unavailableEvidence(
  report: NonNullable<Awaited<ReturnType<typeof readAuditEvidenceReport>>>,
  expectedAt?: string,
) {
  const body = report.body as { completedAt?: unknown };
  return (
    report.siteAuditRun?.state === "queued" ||
    report.siteAuditRun?.state === "running" ||
    (report.siteAuditRetention?.summaryUntil != null &&
      report.siteAuditRetention.summaryUntil <= new Date()) ||
    (expectedAt !== undefined && body?.completedAt !== expectedAt)
  );
}

export async function readSiteAuditIssueOverview(
  projectId: string,
  publicId: string,
  expectedAt?: string,
) {
  return prisma.$transaction(
    async (db) => {
      const report = await readAuditEvidenceReport(db, projectId, publicId);
      if (!report || unavailableEvidence(report, expectedAt)) return null;
      const stored = siteAuditIssueOverview.safeParse(
        (report.body as { issueOverview?: unknown })?.issueOverview,
      );
      if (stored.success) return stored.data;
      if (expiredSiteAuditDetailsAt(report.siteAuditRetention)) return null;
      if (report.siteAuditRun) return collectSiteAuditIssueOverview(db, report.siteAuditRun.id);
      const body = siteAuditResultSchema.safeParse(report.body);
      return body.success ? auditIssueOverviewFromPages(body.data.pages) : null;
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function readSiteAuditIssuePages(input: {
  projectId: string;
  publicId: string;
  issue: SiteAuditRule;
  after: number;
  expectedAt?: string;
  pageUrl?: string;
  urlQuery?: string;
}) {
  const { projectId, publicId, issue, after, expectedAt, pageUrl, urlQuery } = input;
  return prisma.$transaction(
    async (db) => {
      const report = await readAuditEvidenceReport(db, projectId, publicId);
      if (
        !report ||
        unavailableEvidence(report, expectedAt) ||
        expiredSiteAuditDetailsAt(report.siteAuditRetention)
      )
        return null;
      if (report.siteAuditRun)
        return readIssuePageSlice(db, report.siteAuditRun.id, issue, after, pageUrl, urlQuery);
      const body = siteAuditResultSchema.safeParse(report.body);
      if (!body.success) return null;
      const slice = inlineAuditIssuePages(body.data.pages, issue, after, urlQuery);
      if (!pageUrl) return slice;
      return { ...slice, pages: slice.pages.filter(({ page }) => page.url === pageUrl) };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

async function readIssuePageSlice(
  db: Prisma.TransactionClient,
  runId: string,
  issue: SiteAuditRule,
  after: number,
  pageUrl?: string,
  urlQuery?: string,
) {
  const match = pageUrl ? Prisma.sql`AND "urlHash" = ${urlHash(pageUrl)}` : Prisma.empty;
  const queryLower = (urlQuery ?? "").trim().toLowerCase();
  const queryMatch = queryLower
    ? Prisma.sql`AND (
        strpos(lower(COALESCE(facts->>'url', '')), ${queryLower}) > 0
        OR strpos(lower(COALESCE(facts->>'finalUrl', '')), ${queryLower}) > 0
      )`
    : Prisma.empty;
  const rows = await db.$queryRaw<Array<{ facts: unknown; ordinal: number }>>`
    SELECT facts, ordinal FROM site_audit_pages
    WHERE "runId" = ${runId} AND ordinal > ${after}
      ${match}
      ${queryMatch}
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(facts->'issues') issue WHERE ${rule} = ${issue})
    ORDER BY ordinal LIMIT 16`;
  const page = rows.slice(0, 15);
  const pages = page.map((row) => pageSchema.parse(row.facts));
  const observed = new Map<string, number>();
  if (issue === "broken_internal_link") {
    const links = [...new Set(pages.flatMap((page) => page.internalLinks))];
    const targets = await db.$queryRaw<Array<{ url: string; status: number }>>`
      SELECT DISTINCT ON (observed.url) observed.url, (facts->>'status')::int AS status
      FROM site_audit_pages
      CROSS JOIN LATERAL (VALUES (facts->>'url'), (facts->>'finalUrl')) AS observed(url)
      WHERE "runId" = ${runId} AND facts->>'status' IS NOT NULL
        AND observed.url = ANY(${links}::text[])
      ORDER BY observed.url, ordinal DESC`;
    for (const target of targets) observed.set(target.url, target.status);
  }
  return {
    pages: auditIssuePageEvidence(pages, observed),
    next: rows.length > page.length ? (page.at(-1)?.ordinal ?? null) : null,
  };
}
