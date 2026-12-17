import { describe, expect, it, vi } from "vitest";
import { enrichIssueGroupsWithImpact } from "./issue-impact";

describe("enrichIssueGroupsWithImpact", () => {
  it("attaches GSC clicks, Top-10 keywords, and AI citations and sorts within severity", async () => {
    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce([
        { rule: "missing_title", urls: ["https://example.com/low"] },
        { rule: "canonical_mismatch", urls: ["https://example.com/money/"] },
      ])
      .mockResolvedValueOnce([
        { page: "https://www.example.com/money", clicks: 180, impressions: 2400 },
      ])
      .mockResolvedValueOnce([{ url: "https://example.com/money", top10_count: 4 }])
      .mockResolvedValueOnce([{ url: "https://example.com/money", cite_count: 3 }]);

    const groups = await enrichIssueGroupsWithImpact({ $queryRaw: queryRaw } as never, {
      projectId: "prj_1",
      runId: "run_1",
      groups: [
        { rule: "missing_title", count: 5 },
        { rule: "canonical_mismatch", count: 2 },
      ],
    });

    expect(groups[0]).toEqual({
      rule: "canonical_mismatch",
      count: 2,
      impact: { clicks: 180, impressions: 2400, top10Keywords: 4, aiCitations: 3 },
    });
    expect(groups[1]).toEqual({ rule: "missing_title", count: 5 });
  });

  it("falls back safely to original groups when queries fail", async () => {
    const groups = await enrichIssueGroupsWithImpact(
      { $queryRaw: vi.fn().mockRejectedValue(new Error("db error")) } as never,
      {
        projectId: "prj_1",
        runId: "run_1",
        groups: [{ rule: "missing_title", count: 1 }],
      },
    );
    expect(groups).toEqual([{ rule: "missing_title", count: 1 }]);
  });
});
