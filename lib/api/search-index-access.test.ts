import "./search-index.test-support";

import { dispatchMcpTool } from "@/lib/mcp/tools";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { documentedSitemap } from "@/lib/providers/analytics/gsc-indexing-fixtures.test-support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleApiRequest } from "./router";
import { createSearchIndexRequest, noGoogleCalls, projectId } from "./search-index.test-support";

const requestAccess = vi.hoisted(() => ({
  assertOperationAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertOperationAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
  assertRequestAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertRequestAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  ...requestAccess,
  withRequestAccessScope: <T>(run: () => Promise<T>) => run(),
}));
beforeEach(() => {
  for (const check of Object.values(requestAccess)) check.mockReset();
});

const request = createSearchIndexRequest(handleApiRequest);

describe("Page indexing request access", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["list", "read", "inspect"] as const)(
    "refuses %s before any provider call",
    async (operation) => {
      requestAccess.assertRequestAccess.mockRejectedValueOnce(
        new OperationAccessDeniedError({ reason: "activation_required" }),
      );
      const response =
        operation === "list"
          ? await request("GET", "sitemaps")
          : operation === "read"
            ? await request("GET", `sitemaps/${encodeURIComponent(documentedSitemap.path)}`)
            : await request("POST", "inspections", { urls: ["https://example.com/blog/page"] });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "activation_required" });
      noGoogleCalls();
    },
  );

  it("preserves the activation reason through the inspection MCP tool", async () => {
    requestAccess.assertRequestAccess.mockRejectedValueOnce(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    await expect(
      dispatchMcpTool(
        "inspect_search_index_urls",
        {
          project_id: projectId,
          urls: ["https://example.com/blog/page"],
        },
        "fixture",
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 403,
      payload: { code: "activation_required" },
    });
    noGoogleCalls();
  });
});
