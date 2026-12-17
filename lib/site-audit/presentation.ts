import type { SiteAuditPage, SiteAuditResult } from "./schema";

export const numericIssueKeys = {
  http_error: "issues.http_error",
  h1_count: "issues.h1_count",
  missing_image_alt: "issues.missing_image_alt",
  broken_internal_link: "issues.broken_internal_link",
  nofollow_internal_link: "issues.nofollow_internal_link",
} as const;

export const plainIssueKeys = {
  missing_title: "issues.missing_title",
  missing_description: "issues.missing_description",
  noindex: "issues.noindex",
  non_html: "issues.non_html",
  robots_disallowed: "issues.robots_disallowed",
  canonical_orphan: "issues.canonical_orphan",
  redirect_3xx: "issues.redirect_3xx",
  redirect_chain: "issues.redirect_chain",
  redirected_orphan: "issues.redirected_orphan",
  orphan_page: "issues.orphan_page",
  canonical_mismatch: "issues.canonical_mismatch",
  title_too_long: "issues.title_too_long",
  duplicate_title: "issues.duplicate_title",
  duplicate_description: "issues.duplicate_description",
  hreflang_invalid: "issues.hreflang_invalid",
  hreflang_incomplete: "issues.hreflang_incomplete",
  invalid_json_ld: "issues.invalid_json_ld",
  http_to_https_redirect: "issues.http_to_https_redirect",
  missing_canonical: "issues.missing_canonical",
  title_too_short: "issues.title_too_short",
  description_too_long: "issues.description_too_long",
} as const;

export function hasAuditContent(page: SiteAuditPage): boolean {
  return (
    page.status !== null &&
    page.status !== 429 &&
    !page.issues.some((issue) => issue.code === "non_html")
  );
}

export function auditCoverage(result: SiteAuditResult) {
  const fetched = result.pages.filter((page) => page.status !== null && page.status !== 429);
  return {
    pages: fetched.length,
    unavailable: result.pages.length - fetched.length,
    indexable: fetched.filter((page) => hasAuditContent(page) && page.indexable).length,
  };
}
