import { z } from "zod";
import type { SiteAuditIssue, SiteAuditPage } from "./schema";

export const siteAuditRule = z.enum([
  "http_5xx",
  "http_404",
  "http_error",
  "fetch_failed",
  "canonical_orphan",
  "broken_internal_link",
  "redirect_3xx",
  "redirect_chain",
  "redirected_orphan",
  "orphan_page",
  "canonical_mismatch",
  "missing_title",
  "title_too_long",
  "duplicate_title",
  "h1_count",
  "missing_description",
  "duplicate_description",
  "missing_image_alt",
  "hreflang_invalid",
  "hreflang_incomplete",
  "invalid_json_ld",
  "noindex",
  "http_to_https_redirect",
  "missing_canonical",
  "title_too_short",
  "description_too_long",
  "nofollow_internal_link",
  "non_html",
  "robots_disallowed",
  "other",
]);

export type SiteAuditRule = z.infer<typeof siteAuditRule>;
export type SiteAuditSeverity = "error" | "warning" | "info";

const ERROR_RULES = new Set<SiteAuditRule>([
  "http_5xx",
  "http_404",
  "http_error",
  "fetch_failed",
  "canonical_orphan",
]);

const WARNING_RULES = new Set<SiteAuditRule>([
  "broken_internal_link",
  "redirect_3xx",
  "redirect_chain",
  "redirected_orphan",
  "orphan_page",
  "canonical_mismatch",
  "missing_title",
  "title_too_long",
  "duplicate_title",
  "h1_count",
  "missing_description",
  "duplicate_description",
  "missing_image_alt",
  "hreflang_invalid",
  "hreflang_incomplete",
  "invalid_json_ld",
]);

export function siteAuditRuleSeverity(rule: SiteAuditRule): SiteAuditSeverity {
  if (ERROR_RULES.has(rule)) return "error";
  if (WARNING_RULES.has(rule)) return "warning";
  return "info";
}

export const siteAuditIssueImpact = z.object({
  clicks: z.number().int().nonnegative(),
  impressions: z.number().int().nonnegative(),
  top10Keywords: z.number().int().nonnegative(),
  aiCitations: z.number().int().nonnegative(),
});
export type SiteAuditIssueImpact = z.infer<typeof siteAuditIssueImpact>;

export const siteAuditIssueGroup = z.object({
  rule: siteAuditRule,
  count: z.number().int().positive(),
  previousCount: z.number().int().nonnegative().optional(),
  delta: z.number().int().optional(),
  changeStatus: z.enum(["new", "worsened", "improved", "unchanged"]).optional(),
  impact: siteAuditIssueImpact.optional(),
});
export type SiteAuditIssueGroup = z.infer<typeof siteAuditIssueGroup>;

export const siteAuditDiffSummary = z.object({
  previousReportId: z.string(),
  previousCompletedAt: z.string(),
  previousHealthScore: z.number().int().min(0).max(100),
  healthScore: z.number().int().min(0).max(100),
  healthScoreDelta: z.number().int(),
  newErrors: z.number().int().nonnegative(),
  resolvedErrors: z.number().int().nonnegative(),
  resolvedRules: z
    .array(
      z.object({
        rule: siteAuditRule,
        severity: z.enum(["error", "warning", "info"]),
        previousCount: z.number().int().positive(),
      }),
    )
    .max(20),
});
export type SiteAuditDiffSummary = z.infer<typeof siteAuditDiffSummary>;

export const siteAuditIssueOverview = z.object({
  groups: z.array(siteAuditIssueGroup),
  fetched: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
  unavailable: z.number().int().nonnegative(),
  diff: siteAuditDiffSummary.optional(),
});
export type SiteAuditIssueOverview = z.infer<typeof siteAuditIssueOverview>;
export type SiteAuditIssuePage = {
  page: SiteAuditPage;
  brokenLinks: { url: string; status: number }[];
};

export function auditIssueRule(issue: SiteAuditIssue, status: number | null) {
  if (issue.code === "http_error") {
    if (status !== null && status >= 500) return "http_5xx";
    if (status === 404) return "http_404";
  }
  const known = siteAuditRule.safeParse(issue.code);
  return known.success ? known.data : "other";
}

export function orderAuditIssueGroups(
  counts: ReadonlyMap<SiteAuditRule, number>,
): SiteAuditIssueGroup[] {
  return siteAuditRule.options.flatMap((rule) => {
    const count = counts.get(rule);
    return count ? [{ rule, count }] : [];
  });
}

export function auditIssueOverviewFromPages(pages: SiteAuditPage[]): SiteAuditIssueOverview {
  const counts = new Map<SiteAuditRule, number>();
  let fetched = 0;
  let blocked = 0;
  let unavailable = 0;
  for (const page of pages) {
    const rules = new Set(page.issues.map((issue) => auditIssueRule(issue, page.status)));
    if (page.status !== null && page.status !== 429) fetched += 1;
    else if (rules.has("robots_disallowed")) blocked += 1;
    else unavailable += 1;
    for (const rule of rules) {
      counts.set(rule, (counts.get(rule) ?? 0) + 1);
    }
  }
  return { groups: orderAuditIssueGroups(counts), fetched, blocked, unavailable };
}

export function auditIssuePageEvidence(
  pages: SiteAuditPage[],
  observed: Map<string, number>,
): SiteAuditIssuePage[] {
  return pages.map((page) => ({
    page,
    brokenLinks: page.internalLinks.flatMap((url) => {
      const status = observed.get(url);
      return status !== undefined && status >= 400 && status !== 429 ? [{ url, status }] : [];
    }),
  }));
}

export function inlineAuditIssuePages(
  pages: SiteAuditPage[],
  rule: SiteAuditRule,
  after = 0,
  urlQuery = "",
) {
  const needle = urlQuery.trim().toLowerCase();
  const affected = pages
    .filter((page) => {
      if (!page.issues.some((issue) => auditIssueRule(issue, page.status) === rule)) return false;
      if (!needle) return true;
      return (
        page.url.toLowerCase().includes(needle) || page.finalUrl.toLowerCase().includes(needle)
      );
    })
    .slice(after);
  const observed =
    rule === "broken_internal_link" ? auditHttpStatuses(pages) : new Map<string, number>();
  return { pages: auditIssuePageEvidence(affected, observed), next: null };
}

export function auditHttpStatuses(pages: SiteAuditPage[]) {
  const observed = new Map<string, number>();
  for (const { url, finalUrl, status } of pages) {
    if (status === null) continue;
    observed.set(url, status);
    observed.set(finalUrl, status);
  }
  return observed;
}
