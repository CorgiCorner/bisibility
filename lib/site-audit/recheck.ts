import {
  AuditRobotsDisallowedError,
  type AuditTransport,
  type CrawlBudget,
  fetchAuditPage,
  MAX_DURATION_MS,
} from "./fetch";
import { inspectHtml } from "./html";
import { auditIssueRule, type SiteAuditIssuePage, type SiteAuditRule } from "./issue-overview";
import { hasAuditContent } from "./presentation";
import { MAX_RECHECK_TARGETS, type SiteAuditRecheckResult } from "./recheck-contract";
import { auditRobotsPolicy } from "./robots";
import { auditRedirectUrl, auditTarget } from "./target";

type SiteAuditRecheckState = SiteAuditRecheckResult["state"];

export type SiteAuditRecheckFinding = {
  page: Pick<SiteAuditIssuePage["page"], "url" | "finalUrl">;
  brokenLinks: SiteAuditIssuePage["brokenLinks"];
};

type RecheckInput = {
  projectDomain: string;
  finding: SiteAuditRecheckFinding;
  rule: SiteAuditRule;
};

export async function checkSiteAuditFinding(
  { projectDomain, finding, rule }: RecheckInput,
  transport: AuditTransport = {},
  control: { signal?: AbortSignal; hasLease?: () => Promise<boolean> } = {},
): Promise<SiteAuditRecheckResult & { pages: number; requests: number }> {
  const origin = auditTarget(projectDomain).origin;
  const source = inProjectScope(finding.page.url, origin);
  const now = transport.now ?? Date.now;
  const deadline = AbortSignal.timeout(MAX_DURATION_MS);
  const { signal, hasLease } = control;
  const budget: CrawlBudget = {
    origin,
    deadline: now() + MAX_DURATION_MS,
    requests: 0,
    pageRequests: 0,
    hasLease,
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  };
  let pages = 0;
  async function fetchPage(url: URL) {
    const before = budget.pageRequests ?? 0;
    try {
      return await fetchAuditPage(url, budget, transport);
    } finally {
      if ((budget.pageRequests ?? 0) > before) pages++;
    }
  }
  const result = (
    state: SiteAuditRecheckState,
    observedStatus: number | null = null,
    targets: SiteAuditRecheckResult["targets"] = [],
  ) => ({
    state,
    observedStatus,
    targets,
    checkedAt: new Date(now()).toISOString(),
    pages,
    requests: budget.requests,
  });
  if (!source || rule === "other" || (hasLease && !(await hasLease())))
    return result("not_checked");
  const robots = auditRobotsPolicy(new URL(origin), budget, transport, []);
  budget.disallowed = robots.disallowed;
  let inspected: ReturnType<typeof inspectHtml>;
  try {
    await robots.load(source.origin);
    if (robots.unavailable()) return result("not_checked");
    if (hasLease && !(await hasLease())) return result("not_checked");
    inspected = inspectHtml(await fetchPage(source), source.href);
  } catch (error) {
    return result(
      error instanceof AuditRobotsDisallowedError &&
        rule === "robots_disallowed" &&
        !robots.unavailable()
        ? "present"
        : "not_checked",
    );
  }
  const { page } = inspected;
  const { status } = page;
  if (status === null || status === 429 || robots.unavailable())
    return result("not_checked", status);
  if (rule === "robots_disallowed" || rule === "fetch_failed") return result("fixed", status);
  const upstreamError = status < 200 || status >= 300;
  if (rule === "http_404" || rule === "http_5xx" || rule === "http_error") {
    if (!upstreamError) return result("fixed", status);
    const present = page.issues.some((issue) => auditIssueRule(issue, status) === rule);
    return result(present ? "present" : "not_checked", status);
  }
  if (upstreamError || (rule !== "non_html" && !hasAuditContent(page))) {
    return result("not_checked", status);
  }
  if (rule !== "broken_internal_link") {
    const present = page.issues.some((issue) => auditIssueRule(issue, status) === rule);
    return result(present ? "present" : "fixed", status);
  }
  const targets: SiteAuditRecheckResult["targets"] = [];
  const states: SiteAuditRecheckState[] = [];
  const discoveryComplete =
    inspected.discoveryComplete &&
    new URL(page.finalUrl).origin === inProjectScope(finding.page.finalUrl, origin)?.origin;
  for (const original of finding.brokenLinks.slice(0, MAX_RECHECK_TARGETS)) {
    if (hasLease && !(await hasLease())) return result("not_checked", page.status, targets);
    const target = inProjectScope(original.url, origin);
    let status: number | null = null;
    if (target && !budget.signal.aborted) {
      try {
        status = (await fetchPage(target)).status;
      } catch {
        // A missing response is insufficient to verify a fix.
      }
    }
    targets.push({ url: original.url, status });
    states.push(linkState(status, inspected.discovered.includes(original.url), discoveryComplete));
  }
  const state = states.includes("present")
    ? "present"
    : states.length > 0 &&
        states.length === finding.brokenLinks.length &&
        states.every((value) => value === "fixed")
      ? "fixed"
      : "not_checked";
  return result(robots.unavailable() ? "not_checked" : state, page.status, targets);
}

function inProjectScope(value: string, origin: string) {
  if (!URL.canParse(value)) return null;
  const target = auditRedirectUrl(value, new URL(origin), origin);
  return target?.href === value ? target : null;
}

function linkState(status: number | null, stillLinked: boolean, discoveryComplete: boolean) {
  if (status === null || status === 429) return "not_checked";
  if (status >= 200 && status < 300) return "fixed";
  if (stillLinked) return "present";
  return discoveryComplete ? "fixed" : "not_checked";
}
