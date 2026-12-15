import { z } from "zod";
import type { SiteAuditIssue, SiteAuditPage } from "./schema";

export const siteAuditRule = z.enum([
  "http_5xx",
  "http_404",
  "http_error",
  "broken_internal_link",
  "fetch_failed",
  "missing_title",
  "missing_description",
  "h1_count",
  "missing_image_alt",
  "noindex",
  "non_html",
  "robots_disallowed",
  "other",
]);

export type SiteAuditRule = z.infer<typeof siteAuditRule>;
export type SiteAuditSeverity = "error" | "warning" | "info";

export function siteAuditRuleSeverity(rule: SiteAuditRule): SiteAuditSeverity {
  if (
    rule === "http_5xx" ||
    rule === "http_404" ||
    rule === "http_error" ||
    rule === "fetch_failed"
  ) {
    return "error";
  }
  if (
    rule === "broken_internal_link" ||
    rule === "missing_title" ||
    rule === "missing_description" ||
    rule === "h1_count" ||
    rule === "missing_image_alt"
  ) {
    return "warning";
  }
  return "info";
}

export const siteAuditIssueOverview = z.object({
  groups: z.array(z.object({ rule: siteAuditRule, count: z.number().int().positive() })),
  fetched: z.number().int().nonnegative(),
  blocked: z.number().int().nonnegative(),
  unavailable: z.number().int().nonnegative(),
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

export function orderAuditIssueGroups(counts: ReadonlyMap<SiteAuditRule, number>) {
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
