import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { reportServerMessage } from "@/lib/observability/server-message";
import {
  type SiteAuditIssueGroup,
  type SiteAuditIssueImpact,
  type SiteAuditRule,
  siteAuditRuleSeverity,
} from "./issue-overview";

const SEVERITY_ORDER: Record<"error" | "warning" | "info", number> = {
  error: 0,
  warning: 1,
  info: 2,
};

function normKey(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    u.search = "";
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path.toLowerCase()}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, "");
  }
}

function emptyImpact(): SiteAuditIssueImpact {
  return { clicks: 0, impressions: 0, top10Keywords: 0, aiCitations: 0 };
}

function impactScore(impact?: SiteAuditIssueImpact): number {
  if (!impact) return 0;
  return (
    impact.clicks * 3 +
    impact.top10Keywords * 25 +
    impact.aiCitations * 20 +
    Math.min(100, Math.floor(impact.impressions / 50))
  );
}

/**
 * Enriches issue groups with free ($0 external cost) business impact signals
 * from stored Google Search Console traffic, Top-10 Rank Tracker keywords,
 * and AI Visibility citations, and sorts within severity by impact + count.
 */
export async function enrichIssueGroupsWithImpact(
  db: Prisma.TransactionClient,
  input: ImpactInput,
): Promise<SiteAuditIssueGroup[]> {
  if (!input.groups.length) return input.groups;
  // Callers save the audit summary in one transaction. A failed statement aborts the whole
  // transaction, so catching the error alone is not enough: roll back to a savepoint so the
  // summary still commits without impact signals.
  await db.$executeRaw`SAVEPOINT site_audit_issue_impact`;
  try {
    const groups = await rankGroupsByImpact(db, input);
    await db.$executeRaw`RELEASE SAVEPOINT site_audit_issue_impact`;
    return groups;
  } catch (error) {
    await db.$executeRaw`ROLLBACK TO SAVEPOINT site_audit_issue_impact`;
    void reportServerMessage("Site audit: issue impact signals unavailable", {
      level: "warning",
      fingerprint: ["site-audit-issue-impact"],
      extra: { runId: input.runId, code: errorCode(error) },
    });
    return input.groups;
  }
}

type ImpactInput = {
  projectId: string;
  runId: string;
  groups: SiteAuditIssueGroup[];
  now?: Date;
};

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code.slice(0, 32) : undefined;
}

async function rankGroupsByImpact(
  db: Prisma.TransactionClient,
  input: ImpactInput,
): Promise<SiteAuditIssueGroup[]> {
  const now = input.now ?? new Date();
  const since30d = new Date(now.getTime() - 30 * 86_400_000);
  const ruleUrls = await db.$queryRaw<Array<{ rule: string; urls: string[] }>>`
      SELECT rule, ARRAY_AGG(DISTINCT u) FILTER (WHERE u IS NOT NULL) AS urls
      FROM (
        SELECT
          CASE
            WHEN issue->>'code' = 'http_error' AND (facts->>'status')::int >= 500 THEN 'http_5xx'
            WHEN issue->>'code' = 'http_error' AND facts->>'status' = '404' THEN 'http_404'
            ELSE issue->>'code'
          END AS rule,
          COALESCE(NULLIF(facts->>'finalUrl', ''), facts->>'url') AS u
        FROM site_audit_pages
        CROSS JOIN LATERAL jsonb_array_elements(facts->'issues') AS issue
        WHERE "runId" = ${input.runId}
      ) sub
      GROUP BY rule`;

  const urlsByRule = new Map<string, Set<string>>();
  const allNorms = new Set<string>();
  for (const row of ruleUrls) {
    const set = new Set<string>();
    for (const u of row.urls ?? []) {
      const key = normKey(u);
      if (key) {
        set.add(key);
        allNorms.add(key);
      }
    }
    urlsByRule.set(row.rule, set);
  }
  if (!allNorms.size) return input.groups;

  // Sequential: a transaction runs one statement at a time, and nothing stays in flight when a
  // failure rolls back to the savepoint.
  const gscRows = await db.$queryRaw<Array<{ page: string; clicks: number; impressions: number }>>`
        SELECT page, COALESCE(SUM(clicks), 0)::int AS clicks, COALESCE(SUM(impressions), 0)::int AS impressions
        FROM search_analytics_page_daily
        WHERE "projectId" = ${input.projectId} AND date >= ${since30d}
        GROUP BY page
        ORDER BY clicks DESC
        LIMIT 500`;
  const rankRows = await db.$queryRaw<Array<{ url: string; top10_count: number }>>`
        SELECT latest."rankingUrl" AS url, COUNT(*)::int AS top10_count
        FROM (
          SELECT DISTINCT ON (rc."keywordId") rc."keywordId", rc."rankingUrl", rc.position
          FROM rank_checks rc
          JOIN keywords k ON k.id = rc."keywordId"
          WHERE k."projectId" = ${input.projectId}
            AND k."archivedAt" IS NULL
            AND rc.status = 'completed'
          ORDER BY rc."keywordId", rc."checkedAt" DESC, rc.id DESC
        ) latest
        WHERE latest.position BETWEEN 1 AND 10 AND latest."rankingUrl" IS NOT NULL
        GROUP BY latest."rankingUrl"`;
  const aiRows = await db.$queryRaw<Array<{ url: string; cite_count: number }>>`
        SELECT c.url, COUNT(*)::int AS cite_count
        FROM ai_tracking_citations c
        JOIN ai_tracking_samples s ON s.id = c."sampleId"
        WHERE s."projectId" = ${input.projectId} AND s."createdAt" >= ${since30d}
        GROUP BY c.url
        ORDER BY cite_count DESC
        LIMIT 300`;

  const impactByNorm = new Map<string, SiteAuditIssueImpact>();
  const getOrInit = (key: string) => {
    let existing = impactByNorm.get(key);
    if (!existing) {
      existing = emptyImpact();
      impactByNorm.set(key, existing);
    }
    return existing;
  };

  for (const row of gscRows) {
    const key = normKey(row.page);
    if (!allNorms.has(key)) continue;
    const entry = getOrInit(key);
    entry.clicks += row.clicks;
    entry.impressions += row.impressions;
  }
  for (const row of rankRows) {
    const key = normKey(row.url);
    if (!allNorms.has(key)) continue;
    getOrInit(key).top10Keywords += row.top10_count;
  }
  for (const row of aiRows) {
    const key = normKey(row.url);
    if (!allNorms.has(key)) continue;
    getOrInit(key).aiCitations += row.cite_count;
  }

  const enriched = input.groups.map((group) => {
    const ruleNorms = urlsByRule.get(group.rule as SiteAuditRule);
    if (!ruleNorms?.size) return group;
    const total = emptyImpact();
    for (const key of ruleNorms) {
      const hit = impactByNorm.get(key);
      if (!hit) continue;
      total.clicks += hit.clicks;
      total.impressions += hit.impressions;
      total.top10Keywords += hit.top10Keywords;
      total.aiCitations += hit.aiCitations;
    }
    const hasAny =
      total.clicks > 0 || total.impressions > 0 || total.top10Keywords > 0 || total.aiCitations > 0;
    return hasAny ? { ...group, impact: total } : group;
  });

  return [...enriched].sort((a, b) => {
    const sevDiff =
      SEVERITY_ORDER[siteAuditRuleSeverity(a.rule)] - SEVERITY_ORDER[siteAuditRuleSeverity(b.rule)];
    if (sevDiff !== 0) return sevDiff;
    const impDiff = impactScore(b.impact) - impactScore(a.impact);
    if (impDiff !== 0) return impDiff;
    return b.count - a.count;
  });
}
