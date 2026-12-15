import { UnsupportedBacklinksTargetError } from "@/lib/backlinks/target";
import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { DeploymentAdmissionExhaustedError } from "@/lib/providers/execution-extension-errors";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyzeBacklinksAction,
  loadMoreBacklinkRowsAction,
  loadReferringDomainsAction,
} from "./backlinks";

const mocks = vi.hoisted(() => ({
  actor: { id: "user_1" },
  analyze: vi.fn(),
  loadMore: vi.fn(),
  loadReferringDomains: vi.fn(),
  project: { id: "project_1", publicId: "prj_1" },
  requireScope: vi.fn(),
}));

vi.mock("@/lib/backlinks/referring-domains", () => ({
  loadReferringDomains: mocks.loadReferringDomains,
}));
vi.mock("@/lib/backlinks/service", () => ({
  analyzeBacklinks: mocks.analyze,
  loadMoreBacklinkRows: mocks.loadMore,
}));
vi.mock("./_shared", () => ({
  getActionActor: vi.fn(async () => mocks.actor),
  parseActionInput: (schema: { parse: (input: unknown) => unknown }, input: unknown) =>
    schema.parse(input),
  requireProjectScope: mocks.requireScope,
}));

describe("backlinks actions", () => {
  it.each([
    [analyzeBacklinksAction, mocks.analyze],
    [loadMoreBacklinkRowsAction, mocks.loadMore],
  ])("resolves a hosted missing-budget refusal for %s", async (action, service) => {
    service.mockRejectedValueOnce(
      new DeploymentAdmissionExhaustedError("budget", { budgetReason: "budget_missing" }),
    );
    await expect(
      action({
        projectId: "prj_1",
        target: "example.com",
        targetScope: "site",
        includeSubdomains: true,
        limit: 100,
      }),
    ).resolves.toMatchObject({
      ok: false,
      reason: "budget_exhausted",
      budgetReason: "budget_missing",
    });
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireScope.mockResolvedValue(mocks.project);
  });

  it("authorizes and delegates a validated analysis", async () => {
    const outcome = { ok: false, reason: "budget_exhausted" };
    mocks.analyze.mockResolvedValue(outcome);

    await expect(
      analyzeBacklinksAction({
        estimateOnly: true,
        includeSubdomains: false,
        maxCostCents: 8,
        mode: "one_per_domain",
        projectId: "prj_1",
        resultLimit: 300,
        target: " example.com ",
        targetScope: "site",
      }),
    ).resolves.toBe(outcome);

    expect(mocks.requireScope).toHaveBeenCalledWith(mocks.actor, "create", "prj_1", {
      type: "project",
    });
    expect(mocks.analyze).toHaveBeenCalledWith(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        estimateOnly: true,
        fresh: false,
        includeSubdomains: false,
        maxCostCents: 8,
        mode: "one_per_domain",
        resultLimit: 300,
        target: "example.com",
        targetScope: "site",
      },
    );
  });

  it("accepts a zero maximum cost", async () => {
    mocks.analyze.mockResolvedValue({ ok: false, reason: "cost_limit_exceeded" });

    await analyzeBacklinksAction({
      maxCostCents: 0,
      projectId: "prj_1",
      target: "example.com",
    });

    expect(mocks.analyze).toHaveBeenCalledWith(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      expect.objectContaining({ maxCostCents: 0 }),
    );
  });

  it("forwards an explicit provider for estimates, analysis and load-more", async () => {
    const input = {
      projectId: "prj_1",
      provider: " fixture_b ",
      target: "example.com",
      targetScope: "site",
      includeSubdomains: true,
      limit: 100,
    };
    await analyzeBacklinksAction({ ...input, estimateOnly: true });
    await analyzeBacklinksAction(input);
    await loadMoreBacklinkRowsAction(input);
    expect(mocks.analyze).toHaveBeenCalledTimes(2);
    for (const service of [mocks.analyze, mocks.loadMore]) {
      expect(service).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: "project_1" }),
        expect.objectContaining({ provider: "fixture_b" }),
      );
    }
  });

  it("authorizes and delegates validated load-more input", async () => {
    const outcome = { ok: false, reason: "rate_limited" };
    mocks.loadMore.mockResolvedValue(outcome);

    await expect(
      loadMoreBacklinkRowsAction({
        includeSubdomains: true,
        limit: 500,
        projectId: "prj_1",
        target: "example.com",
        targetScope: "site",
      }),
    ).resolves.toBe(outcome);

    expect(mocks.loadMore).toHaveBeenCalledWith(
      { actorId: "user_1", origin: APP_REQUEST_ORIGIN, projectId: "project_1" },
      {
        includeSubdomains: true,
        limit: 500,
        target: "example.com",
        targetScope: "site",
      },
    );
  });

  it("denies a foreign project before calling either service", async () => {
    mocks.requireScope.mockRejectedValue(new Error("You are not authorized."));

    await expect(
      analyzeBacklinksAction({ projectId: "prj_foreign", target: "example.com" }),
    ).rejects.toThrow("not authorized");
    await expect(
      loadMoreBacklinkRowsAction({
        includeSubdomains: true,
        limit: 100,
        projectId: "prj_foreign",
        target: "example.com",
        targetScope: "site",
      }),
    ).rejects.toThrow("not authorized");
    expect(mocks.analyze).not.toHaveBeenCalled();
    expect(mocks.loadMore).not.toHaveBeenCalled();
  });

  it("rejects invalid inputs before authorization", async () => {
    await expect(
      analyzeBacklinksAction({
        maxCostCents: -1,
        projectId: "prj_1",
        resultLimit: 200,
        target: "",
      }),
    ).rejects.toThrow();
    await expect(
      loadMoreBacklinkRowsAction({
        includeSubdomains: true,
        limit: 150,
        projectId: "prj_1",
        target: "example.com",
        targetScope: "site",
      }),
    ).rejects.toThrow();
    expect(mocks.requireScope).not.toHaveBeenCalled();
  });
});

describe("backlinks action target failures", () => {
  beforeEach(() => {
    mocks.analyze.mockReset();
    mocks.loadMore.mockReset();
    mocks.requireScope.mockReset().mockResolvedValue(mocks.project);
  });

  it.each([analyzeBacklinksAction, loadMoreBacklinkRowsAction])(
    "returns a serializable validation result for %s",
    async (action) => {
      const failure = new UnsupportedBacklinksTargetError();
      mocks.analyze.mockRejectedValue(failure);
      mocks.loadMore.mockRejectedValue(failure);
      const result = await action({
        includeSubdomains: true,
        limit: 100,
        projectId: "prj_1",
        target: "localhost",
        targetScope: "site",
      });
      expect(result).toEqual({ ok: false, reason: "unsupported_target", message: failure.message });
      expect(structuredClone(result)).toEqual(result);
      expect(mocks.requireScope).toHaveBeenCalled();
    },
  );

  it.each([analyzeBacklinksAction, loadMoreBacklinkRowsAction])(
    "preserves unexpected service errors for %s",
    async (action) => {
      const failure = new Error("unexpected persistence failure");
      mocks.analyze.mockRejectedValue(failure);
      mocks.loadMore.mockRejectedValue(failure);
      await expect(
        action({
          includeSubdomains: true,
          limit: 100,
          projectId: "prj_1",
          target: "example.com",
          targetScope: "site",
        }),
      ).rejects.toBe(failure);
    },
  );
});

describe("loadReferringDomainsAction payment enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireScope.mockResolvedValue(mocks.project);
  });

  it("rejects non-estimate calls without cost cap or accepted payment before authorization", async () => {
    await expect(
      loadReferringDomainsAction({
        includeSubdomains: true,
        limit: 100,
        offset: 0,
        projectId: "prj_1",
        target: "example.com",
        targetScope: "site",
      }),
    ).rejects.toThrow();
    expect(mocks.requireScope).not.toHaveBeenCalled();
    expect(mocks.loadReferringDomains).not.toHaveBeenCalled();
  });

  it("forces requirePayment=true server-side on paid calls even if client sends requirePayment=false", async () => {
    mocks.loadReferringDomains.mockResolvedValue({ ok: true, rows: [] });
    await loadReferringDomainsAction({
      acceptedPayment: { quoteToken: "signed_token" },
      includeSubdomains: true,
      limit: 100,
      offset: 0,
      projectId: "prj_1",
      requirePayment: false,
      target: "example.com",
      targetScope: "site",
    });
    expect(mocks.loadReferringDomains).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project_1" }),
      expect.objectContaining({
        acceptedPayment: { quoteToken: "signed_token" },
        requirePayment: true,
      }),
    );
  });

  it("allows estimateOnly calls with client requirePayment for quote discovery", async () => {
    mocks.loadReferringDomains.mockResolvedValue({ ok: true, estimate: true });
    await loadReferringDomainsAction({
      estimateOnly: true,
      includeSubdomains: true,
      limit: 100,
      offset: 0,
      projectId: "prj_1",
      requirePayment: true,
      target: "example.com",
      targetScope: "site",
    });
    expect(mocks.loadReferringDomains).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ estimateOnly: true, requirePayment: true }),
    );
  });
});
