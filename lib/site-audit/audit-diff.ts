import {
  type SiteAuditDiffSummary,
  type SiteAuditIssueGroup,
  type SiteAuditIssueOverview,
  type SiteAuditRule,
  siteAuditRuleSeverity,
} from "./issue-overview";

export function computeSiteAuditHealthScore(pages: number, errors: number): number {
  const safePages = Math.max(0, pages);
  const safeErrors = Math.max(0, errors);
  if (safePages <= 0) return 0;
  return Math.max(
    0,
    Math.min(100, Math.round(((safePages - Math.min(safePages, safeErrors)) / safePages) * 100)),
  );
}

export function computeSiteAuditDiff(input: {
  currentGroups: SiteAuditIssueGroup[];
  currentHealthScore: number;
  previous: {
    reportId: string;
    completedAt: string;
    pages: number;
    errors: number;
    healthScore?: number;
    groups: SiteAuditIssueGroup[];
  };
}): {
  groups: SiteAuditIssueGroup[];
  diff: SiteAuditDiffSummary;
} {
  const prevMap = new Map<SiteAuditRule, number>();
  for (const g of input.previous.groups) {
    prevMap.set(g.rule, g.count);
  }
  const currMap = new Map<SiteAuditRule, number>();
  for (const g of input.currentGroups) {
    currMap.set(g.rule, g.count);
  }

  let newErrors = 0;
  const groups: SiteAuditIssueGroup[] = input.currentGroups.map((group) => {
    const previousCount = prevMap.get(group.rule) ?? 0;
    const delta = group.count - previousCount;
    const changeStatus =
      previousCount === 0 ? "new" : delta > 0 ? "worsened" : delta < 0 ? "improved" : "unchanged";
    if (siteAuditRuleSeverity(group.rule) === "error" && delta > 0) {
      newErrors += delta;
    }
    return {
      ...group,
      previousCount,
      delta,
      changeStatus,
    };
  });

  let resolvedErrors = 0;
  const resolvedRules: SiteAuditDiffSummary["resolvedRules"] = [];
  for (const prev of input.previous.groups) {
    const currentCount = currMap.get(prev.rule) ?? 0;
    const severity = siteAuditRuleSeverity(prev.rule);
    if (severity === "error" && prev.count > currentCount) {
      resolvedErrors += prev.count - currentCount;
    }
    if (currentCount === 0 && prev.count > 0) {
      resolvedRules.push({
        rule: prev.rule,
        severity,
        previousCount: prev.count,
      });
    }
  }

  const previousHealthScore =
    input.previous.healthScore ??
    computeSiteAuditHealthScore(input.previous.pages, input.previous.errors);

  return {
    groups,
    diff: {
      previousReportId: input.previous.reportId,
      previousCompletedAt: input.previous.completedAt,
      previousHealthScore,
      healthScore: input.currentHealthScore,
      healthScoreDelta: input.currentHealthScore - previousHealthScore,
      newErrors,
      resolvedErrors,
      resolvedRules: resolvedRules.slice(0, 20),
    },
  };
}

export function attachAuditDiff(
  overview: SiteAuditIssueOverview,
  currentHealthScore: number,
  previous: Parameters<typeof computeSiteAuditDiff>[0]["previous"] | null,
): SiteAuditIssueOverview {
  if (!previous) return overview;
  const computed = computeSiteAuditDiff({
    currentGroups: overview.groups,
    currentHealthScore,
    previous,
  });
  return {
    ...overview,
    groups: computed.groups,
    diff: computed.diff,
  };
}
