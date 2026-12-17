import { describe, expect, it } from "vitest";
import { attachAuditDiff, computeSiteAuditHealthScore } from "./audit-diff";

describe("site audit health score and diff", () => {
  it("computes bounded health score", () => {
    expect(computeSiteAuditHealthScore(0, 0)).toBe(0);
    expect(computeSiteAuditHealthScore(100, 0)).toBe(100);
    expect(computeSiteAuditHealthScore(100, 14)).toBe(86);
    expect(computeSiteAuditHealthScore(10, 25)).toBe(0);
  });

  it("computes per-rule deltas, new errors, and resolved rules", () => {
    const result = attachAuditDiff(
      {
        groups: [
          { rule: "http_404", count: 3 },
          { rule: "missing_canonical", count: 2 },
        ],
        fetched: 50,
        blocked: 0,
        unavailable: 0,
      },
      94,
      {
        reportId: "agr_prev",
        completedAt: "2026-12-09T10:00:00.000Z",
        pages: 50,
        errors: 5,
        healthScore: 90,
        groups: [
          { rule: "http_404", count: 1 },
          { rule: "http_5xx", count: 4 },
        ],
      },
    );

    expect(result.diff).toEqual({
      previousReportId: "agr_prev",
      previousCompletedAt: "2026-12-09T10:00:00.000Z",
      previousHealthScore: 90,
      healthScore: 94,
      healthScoreDelta: 4,
      newErrors: 2,
      resolvedErrors: 4,
      resolvedRules: [{ rule: "http_5xx", severity: "error", previousCount: 4 }],
    });
    expect(result.groups).toEqual([
      { rule: "http_404", count: 3, previousCount: 1, delta: 2, changeStatus: "worsened" },
      { rule: "missing_canonical", count: 2, previousCount: 0, delta: 2, changeStatus: "new" },
    ]);
  });
});
