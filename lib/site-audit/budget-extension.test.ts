import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSiteAuditBudget } from "./budget-extension";

describe("default site audit budget", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [1, 1],
    [10, 10],
    [15, 15],
    [120, 120],
    [600, 500],
  ])("caps a request for %i pages at %i", async (requestedPages, maxPages) => {
    await expect(
      resolveSiteAuditBudget({
        projectId: "project",
        target: "https://example.com/",
        requestedPages,
      }),
    ).resolves.toEqual({ maxPages, priority: 0, stopReason: "page_budget" });
  });

  it("supports configuring the self-host limit via SELF_HOST_SITE_AUDIT_MAX_PAGES", async () => {
    vi.stubEnv("SELF_HOST_SITE_AUDIT_MAX_PAGES", "1200");
    await expect(
      resolveSiteAuditBudget({
        projectId: "project",
        target: "https://example.com/",
        requestedPages: 1500,
      }),
    ).resolves.toEqual({ maxPages: 1200, priority: 0, stopReason: "page_budget" });
  });
});
