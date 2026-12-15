import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PROJECT_PAGES_PER_SYNC } from "./observations";
import { addManualProjectPages, syncProjectPages } from "./sync";

const mocks = vi.hoisted(() => ({
  executeRaw: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $executeRaw: mocks.executeRaw,
    $queryRaw: mocks.queryRaw,
    project: { findFirst: mocks.findFirst, findMany: mocks.findMany },
  },
}));

const now = new Date("2026-11-10T04:00:00.000Z");
const earlier = new Date("2026-10-01T00:00:00.000Z");
const later = new Date("2026-11-01T00:00:00.000Z");

function sqlText(query: TemplateStringsArray | { sql?: string }) {
  if (Array.isArray(query) || "raw" in query) return String(query.join?.(" ") ?? "");
  return query.sql ?? "";
}

describe("syncProjectPages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({ domain: "example.com", id: "project_1" });
    mocks.executeRaw.mockResolvedValue(1);
    mocks.queryRaw.mockImplementation((query: TemplateStringsArray, ...values: unknown[]) => {
      const sql = sqlText(query);
      if (sql.includes("search_analytics_page_daily")) {
        return [
          { firstSeenAt: earlier, lastSeenAt: later, page: "https://www.example.com/pricing/" },
        ];
      }
      if (sql.includes("sitemap_snapshots")) {
        return [
          {
            entries: [
              { loc: "https://example.com/pricing" },
              { loc: "https://other.example/nope" },
            ],
            fetchedAt: later,
            sitemapUrl: "https://example.com/sitemap.xml",
          },
        ];
      }
      if (sql.includes("url_presences")) {
        return [{ createdAt: earlier, lastListedAt: earlier, url: "https://example.com/old/" }];
      }
      if (sql.includes("rank_checks")) {
        return [
          {
            checkedAt: later,
            createdAt: earlier,
            expectedUrl: "https://example.com/pricing",
            targetUrl: "https://example.org/foreign",
          },
        ];
      }
      if (sql.includes("ai_tracking_citations")) {
        return [{ firstSeenAt: earlier, lastSeenAt: later, url: "https://blog.example.com/cited" }];
      }
      if (sql.includes("source = 'manual'")) {
        return [
          {
            detail: { addedBy: "user_1" },
            firstSeenAt: earlier,
            lastSeenAt: earlier,
            path: "/manual",
          },
        ];
      }
      if (sql.includes('INSERT INTO "project_pages"')) {
        const paths = values.find(
          (value): value is string[] => Array.isArray(value) && value.includes("/pricing"),
        );
        return (paths ?? []).map((path) => ({ id: `page_${path}`, path }));
      }
      return [];
    });
  });

  it("excludes creator rows from both analytics sources before deriving website paths", async () => {
    await syncProjectPages("project_1", { now });
    const query = mocks.queryRaw.mock.calls.find((call) =>
      sqlText(call[0]).includes("search_analytics_ai_page_daily"),
    );
    expect(query?.slice(1).filter((value) => value === "sc-creator-profile:%")).toHaveLength(2);
    expect(sqlText(query?.[0]).match(/property NOT LIKE/g)).toHaveLength(2);
    expect(sqlText(query?.[0]).match(/AND impressions > 0/g)).toHaveLength(2);
  });

  it("writes one page per project path and ignores another host", async () => {
    const first = await syncProjectPages("project_1", { now });
    const second = await syncProjectPages("project_1", { now });
    const inserts = mocks.queryRaw.mock.calls.filter((call) =>
      sqlText(call[0]).includes('INSERT INTO "project_pages"'),
    );
    const paths = inserts.map((call) =>
      call.find((value) => Array.isArray(value) && value.includes("/pricing")),
    );

    expect(first).toMatchObject({
      pages: 3,
      projectId: "project_1",
      status: "ok",
      truncated: false,
    });
    expect(second).toEqual(first);
    expect(paths).toEqual([
      ["/manual", "/old", "/pricing"],
      ["/manual", "/old", "/pricing"],
    ]);
    expect(JSON.stringify(inserts)).not.toContain("other.example");
    expect(JSON.stringify(inserts)).not.toContain("example.org");
    expect(sqlText(inserts[0][0])).toContain("LEAST");
    expect(sqlText(inserts[0][0])).toContain("GREATEST");
    expect(
      mocks.executeRaw.mock.calls[0]?.[0] ? sqlText(mocks.executeRaw.mock.calls[0][0]) : "",
    ).toContain("ON CONFLICT");
  });

  it("registers an AI-only URL as a Search Console page", async () => {
    const queryRaw = mocks.queryRaw.getMockImplementation();
    mocks.queryRaw.mockImplementation((query: TemplateStringsArray, ...values: unknown[]) => {
      if (sqlText(query).includes("search_analytics_page_daily")) {
        expect(sqlText(query)).toContain('FROM "search_analytics_ai_page_daily"');
        return [
          { firstSeenAt: earlier, lastSeenAt: later, page: "https://example.com/pricing" },
          { firstSeenAt: earlier, lastSeenAt: later, page: "https://www.example.com/ai-only/" },
        ];
      }
      return queryRaw?.(query, ...values);
    });

    await expect(syncProjectPages("project_1", { now })).resolves.toMatchObject({
      pages: 4,
      status: "ok",
    });
    const insert = mocks.queryRaw.mock.calls.find((call) =>
      sqlText(call[0]).includes('INSERT INTO "project_pages"'),
    );
    expect(insert).toContainEqual(["/ai-only", "/manual", "/old", "/pricing"]);
    const stamp = mocks.executeRaw.mock.calls.find((call) =>
      sqlText(call[0]).includes('INSERT INTO "project_page_sources"'),
    );
    const pageIds = stamp?.find((value) => Array.isArray(value) && value.includes("page_/ai-only"));
    const kinds = stamp?.find((value) => Array.isArray(value) && value.includes("search_console"));
    expect(kinds?.[pageIds?.indexOf("page_/ai-only") ?? -1]).toBe("search_console");
  });

  it("returns a skipped result instead of throwing when the project has no domain", async () => {
    mocks.findFirst.mockResolvedValue({
      domain: "workspace-abcd.bisibility.cloud",
      id: "project_1",
    });
    await expect(syncProjectPages("project_1", { now })).resolves.toMatchObject({
      reason: "missing_domain",
      status: "skipped",
    });
  });

  it("returns an error result when a read fails", async () => {
    mocks.queryRaw.mockRejectedValue(new Error("database unavailable"));
    await expect(syncProjectPages("project_1", { now })).resolves.toMatchObject({
      error: "database unavailable",
      status: "error",
    });
  });

  it("queries persisted site_audit_pages, completed rank_checks, and latest domain overview snapshots", async () => {
    const baseQueryRaw = mocks.queryRaw.getMockImplementation();
    mocks.queryRaw.mockImplementation((query: TemplateStringsArray, ...values: unknown[]) => {
      const sql = sqlText(query);
      if (sql.includes("site_audit_pages")) {
        return Array.from({ length: 16 }, (_, index) => ({
          createdAt: later,
          facts: { url: `https://example.com/crawled-${index + 1}`, status: 200 },
        }));
      }
      return baseQueryRaw?.(query, ...values);
    });

    const result = await syncProjectPages("project_1", { now });
    expect(result).toMatchObject({ pages: 19, status: "ok", truncated: false });

    const sqlCalls = mocks.queryRaw.mock.calls.map((call) => sqlText(call[0]));
    expect(
      sqlCalls.some(
        (sql) => sql.includes('"site_audit_pages"') && sql.includes('"site_audit_runs"'),
      ),
    ).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes("rc.status = 'completed'"))).toBe(true);
    expect(
      sqlCalls.some(
        (sql) =>
          sql.includes('"domain_overview_snapshots"') &&
          sql.includes('ORDER BY latest."fetchedAt" DESC'),
      ),
    ).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('"backlink_snapshots"'))).toBe(true);
  });

  it("flags truncation when site_audit_pages reaches the per-sync read cap", async () => {
    const baseQueryRaw = mocks.queryRaw.getMockImplementation();
    mocks.queryRaw.mockImplementation((query: TemplateStringsArray, ...values: unknown[]) => {
      const sql = sqlText(query);
      if (sql.includes("site_audit_pages")) {
        return Array.from({ length: MAX_PROJECT_PAGES_PER_SYNC + 1 }, () => ({
          createdAt: later,
          facts: { url: "https://example.com/crawled", status: 200 },
        }));
      }
      return baseQueryRaw?.(query, ...values);
    });

    const result = await syncProjectPages("project_1", { now });
    expect(result).toMatchObject({ status: "ok", truncated: true });
  }, 20_000);
});

describe("addManualProjectPages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({ domain: "example.com", id: "project_1" });
    mocks.queryRaw.mockImplementation((query: TemplateStringsArray) => {
      const sql = sqlText(query);
      if (sql.includes("pathHash")) return [{ path: "/pricing" }];
      if (sql.includes('INSERT INTO "project_pages"')) return [{ id: "page_1", path: "/docs" }];
      return [];
    });
    mocks.executeRaw.mockResolvedValue(1);
  });

  it("rejects a foreign host and reports an existing manual page", async () => {
    await expect(
      addManualProjectPages(
        "project_1",
        ["https://example.com/pricing", "https://other.example/nope", "/docs"],
        { id: "user_1" },
        now,
      ),
    ).resolves.toEqual({
      added: 1,
      existing: 1,
      rejected: [
        { line: 2, reason: "This URL is on another site.", value: "https://other.example/nope" },
      ],
    });
  });
});
