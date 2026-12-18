import { reportServerMessage } from "@/lib/observability/server-message";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { enrichIssueGroupsWithImpact } from "./issue-impact";

vi.mock("@/lib/observability/server-message", () => ({ reportServerMessage: vi.fn() }));

function savepointSql(executeRaw: ReturnType<typeof vi.fn>) {
  return executeRaw.mock.calls.map((call) => (call[0] as TemplateStringsArray).join("?"));
}

beforeEach(() => vi.mocked(reportServerMessage).mockClear());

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

    const executeRaw = vi.fn().mockResolvedValue(0);
    const groups = await enrichIssueGroupsWithImpact(
      { $queryRaw: queryRaw, $executeRaw: executeRaw } as never,
      {
        projectId: "prj_1",
        runId: "run_1",
        groups: [
          { rule: "missing_title", count: 5 },
          { rule: "canonical_mismatch", count: 2 },
        ],
      },
    );

    expect(groups[0]).toEqual({
      rule: "canonical_mismatch",
      count: 2,
      impact: { clicks: 180, impressions: 2400, top10Keywords: 4, aiCitations: 3 },
    });
    expect(groups[1]).toEqual({ rule: "missing_title", count: 5 });

    // keywords has no isActive column: filtering on it aborts the caller's transaction.
    const rankSql = (queryRaw.mock.calls[2][0] as TemplateStringsArray).join("?");
    expect(rankSql).toContain('k."archivedAt" IS NULL');
    expect(rankSql).not.toContain("isActive");
    expect(savepointSql(executeRaw)).toEqual([
      "SAVEPOINT site_audit_issue_impact",
      "RELEASE SAVEPOINT site_audit_issue_impact",
    ]);
    expect(reportServerMessage).not.toHaveBeenCalled();
  });

  it("rolls back to its savepoint and reports a code when a query fails", async () => {
    const executeRaw = vi.fn().mockResolvedValue(0);
    const failure = Object.assign(new Error("relation secret_table does not exist"), {
      code: "P2010",
    });
    const groups = await enrichIssueGroupsWithImpact(
      { $queryRaw: vi.fn().mockRejectedValue(failure), $executeRaw: executeRaw } as never,
      {
        projectId: "prj_1",
        runId: "run_1",
        groups: [{ rule: "missing_title", count: 1 }],
      },
    );
    expect(groups).toEqual([{ rule: "missing_title", count: 1 }]);
    expect(savepointSql(executeRaw)).toEqual([
      "SAVEPOINT site_audit_issue_impact",
      "ROLLBACK TO SAVEPOINT site_audit_issue_impact",
    ]);
    expect(reportServerMessage).toHaveBeenCalledWith(
      "Site audit: issue impact signals unavailable",
      expect.objectContaining({ level: "warning", extra: { runId: "run_1", code: "P2010" } }),
    );
    expect(JSON.stringify(vi.mocked(reportServerMessage).mock.calls)).not.toContain("secret_table");
  });

  it("opens no savepoint when there are no groups", async () => {
    const executeRaw = vi.fn();
    const queryRaw = vi.fn();
    const groups = await enrichIssueGroupsWithImpact(
      { $queryRaw: queryRaw, $executeRaw: executeRaw } as never,
      { projectId: "prj_1", runId: "run_1", groups: [] },
    );
    expect(groups).toEqual([]);
    expect(executeRaw).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
