import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  allocation: vi.fn(),
  budget: vi.fn(),
  inline: vi.fn(() => false),
  quote: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/providers/execution-extension", () => ({
  deploymentRankUsesNativeUnits: async () => false,
  hostedRankCheckEstimatedCostCents: async () => null,
  quoteDeploymentRankReservations: mocks.quote,
}));
vi.mock("@/lib/rank-check/inline-execution", () => ({
  inlineRankCheckExecutionEnabled: mocks.inline,
}));
vi.mock("@/lib/rank-check/budget", () => ({
  assertBudgetAvailable: mocks.budget,
  isBudgetExhaustedError: () => false,
}));
vi.mock("@/lib/provider-usage/enforcement", () => ({
  assertProviderAllocationAvailable: mocks.allocation,
  ProviderAllocationExhaustedError: class AllocationExhausted extends Error {},
}));

import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import { estimatedRankCheckCostCents } from "@/lib/rank-check/default-cost";
import { assertLaunchBudget, estimateRunRows } from "./launch-preflight";

describe("estimateRunRows", () => {
  it("ignores a tiny own manual override when the connection is hosted", async () => {
    const depth = 10;
    const expected = estimatedRankCheckCostCents(
      "dataforseo",
      depth,
      null,
      LIST_PROVIDER_RATE_CONTEXT,
    );
    const rows = [{ id: "keyword_1" }] as Parameters<typeof estimateRunRows>[0];
    const connection = {
      costPerCheckCents: 0.0001,
      credentialSource: "hosted",
      id: "connection_1",
      provider: "dataforseo",
      rateContext: { entries: [], manualAmountCents: 0.0001 },
    } as Parameters<typeof estimateRunRows>[3];
    const result = await estimateRunRows(rows, depth, {}, connection);
    expect(expected).toBeGreaterThan(0.0001);
    expect(result.targets[0].cost).toBe((expected ?? 0) * result.maxReadsPerCheck);
    expect(result.native.quantity).toBe((expected ?? 0) * result.maxReadsPerCheck);
  });

  it("uses exact request quotes for each target and its native allocation", async () => {
    const rows = [{ id: "plain" }, { id: "operator" }] as Parameters<typeof estimateRunRows>[0];
    const connection = {
      credentialSource: "own",
      provider: "dataforseo",
      rateContext: { entries: [], manualAmountCents: null },
    } as Parameters<typeof estimateRunRows>[3];
    const result = await estimateRunRows(rows, 10, {}, connection, [0.2, 1]);
    expect(result.targets.map((target) => target.cost)).toEqual([0.4, 2]);
    expect(result.costCents).toBe(2.4);
    expect(result.native.quantity).toBe(2.4);
    expect(result.maxReadsPerCheck).toBe(2);
  });
});

describe("estimateRunRows quotes the most a run can cost", () => {
  const rows = [{ id: "plain" }, { id: "operator" }] as Parameters<typeof estimateRunRows>[0];
  const own = {
    credentialSource: "own",
    provider: "dataforseo",
    rateContext: { entries: [], manualAmountCents: null },
  } as Parameters<typeof estimateRunRows>[3];
  const oneRead =
    estimatedRankCheckCostCents("dataforseo", 10, null, LIST_PROVIDER_RATE_CONTEXT) ?? 0;

  afterEach(() => mocks.inline.mockReturnValue(false));

  it("covers the possible second read of every inline own-key DataForSEO check", async () => {
    mocks.inline.mockReturnValue(true);
    const listed = await estimateRunRows(rows, 10, {}, own);
    expect(oneRead).toBeGreaterThan(0);
    expect(listed.maxReadsPerCheck).toBe(2);
    expect(listed.targets.map((target) => target.cost)).toEqual([oneRead * 2, oneRead * 2]);
    expect(listed.costCents).toBe(oneRead * 4);
    expect(listed.native.quantity).toBe(Number((oneRead * 4).toFixed(6)));

    const exact = await estimateRunRows(rows, 10, {}, own, [0.2, 1]);
    expect(exact.targets.map((target) => target.cost)).toEqual([0.4, 2]);
    expect(exact.costCents).toBe(2.4);
    expect(exact.native.quantity).toBe(2.4);
  });

  it("quotes two reads for a queued DataForSEO deployment", async () => {
    mocks.inline.mockReturnValue(false);
    const result = await estimateRunRows(rows, 10, {}, own, [0.2, 1]);
    expect(result.maxReadsPerCheck).toBe(2);
    expect(result.targets.map((target) => target.cost)).toEqual([0.4, 2]);
    expect(result.costCents).toBe(2.4);
  });

  it("quotes one read for another provider", async () => {
    mocks.inline.mockReturnValue(true);
    const result = await estimateRunRows(rows, 10, {}, { ...own, provider: "serpapi" }, [0.2, 1]);
    expect(result.maxReadsPerCheck).toBe(1);
    expect(result.targets.map((target) => target.cost)).toEqual([0.2, 1]);
    expect(result.costCents).toBe(1.2);
  });

  it("quotes the one-page list price when restoration is off and the surcharge page when it is on", async () => {
    const on = await estimateRunRows(rows, 10, { restoreAlteredSerpResults: true }, own);
    const off = await estimateRunRows(rows, 10, { restoreAlteredSerpResults: false }, own);
    expect(on.targets.map((target) => target.cost)).toEqual([oneRead * 2, oneRead * 2]);
    expect(on.native.quantity).toBe(oneRead * 4);
    expect(off.targets.map((target) => target.perReadCost)).toEqual([0.2, 0.2]);
    expect(off.targets.map((target) => target.cost)).toEqual([0.2, 0.2]);
    expect(off.native.quantity).toBe(0.4);
    expect(off.costCents).toBe(0.4);
  });

  it("quotes two reads for an inline Credits DataForSEO check and one when restoration is off", async () => {
    mocks.inline.mockReturnValue(true);
    const hosted = { ...own, credentialSource: "hosted", id: "connection_1" } as typeof own;
    const result = await estimateRunRows(rows, 10, {}, hosted, [0.2, 1]);
    expect(result.maxReadsPerCheck).toBe(2);
    expect(result.targets.map((target) => target.perReadCost)).toEqual([0.2, 1]);
    expect(result.targets.map((target) => target.reads)).toEqual([2, 2]);
    expect(result.targets.map((target) => target.cost)).toEqual([0.4, 2]);
    expect(result.costCents).toBe(2.4);

    const off = await estimateRunRows(
      rows,
      10,
      { restoreAlteredSerpResults: false },
      hosted,
      [0.2, 1],
    );
    expect(off.maxReadsPerCheck).toBe(1);
    expect(off.targets.map((target) => target.perReadCost)).toEqual([0.2, 1]);
    expect(off.targets.map((target) => target.cost)).toEqual([0.2, 1]);
    expect(off.costCents).toBe(1.2);
  });
});

describe("assertLaunchBudget", () => {
  const client = { $queryRaw: vi.fn() };
  const input = { project: { id: "project_1" }, origin: { source: "app" } };
  const estimate = {
    costCents: 2,
    targets: [{ keywordId: "keyword_1", cost: 2, depth: 10 }],
  };

  it("checks a hosted launch against the customer charge and skips allocation", async () => {
    mocks.quote.mockResolvedValue({ prices: { keyword_1: "1.5000" } });
    mocks.budget.mockResolvedValue({ capCents: 100, spentCents: 0 });
    await assertLaunchBudget(
      input as never,
      { credentialSource: "hosted", id: "connection_1", provider: "serpapi" } as never,
      estimate as never,
      new Date("2026-10-01T00:00:00.000Z"),
      client as never,
    );
    expect(mocks.budget).toHaveBeenCalledWith(
      "project_1",
      expect.any(Date),
      expect.objectContaining({
        estimatedCostCents: 2,
        estimatedCustomerCents: 1.5,
        funding: "platform",
      }),
    );
    expect(mocks.allocation).not.toHaveBeenCalled();
  });

  it("keeps a your-key launch on the provider cost and its allocation preflight", async () => {
    mocks.budget.mockResolvedValue({ capCents: 100, spentCents: 0 });
    await assertLaunchBudget(
      input as never,
      { credentialSource: "own", id: "connection_1", provider: "dataforseo" } as never,
      estimate as never,
      new Date("2026-10-01T00:00:00.000Z"),
      client as never,
    );
    expect(mocks.budget.mock.calls.at(-1)?.[2]).toMatchObject({
      estimatedCostCents: 2,
      funding: "byok",
    });
    expect(mocks.budget.mock.calls.at(-1)?.[2]).not.toHaveProperty("estimatedCustomerCents");
    expect(mocks.allocation).toHaveBeenCalled();
  });

  it("skips a hosted launch that has no positive provider cost to quote", async () => {
    mocks.budget.mockClear();
    mocks.quote.mockClear();
    await assertLaunchBudget(
      input as never,
      { credentialSource: "hosted", id: "connection_1", provider: "serpapi" } as never,
      { costCents: 0, targets: [{ keywordId: "keyword_1", cost: 0, depth: 10 }] } as never,
      new Date("2026-10-01T00:00:00.000Z"),
      client as never,
    );
    expect(mocks.budget).not.toHaveBeenCalled();
    expect(mocks.quote).not.toHaveBeenCalled();
  });
});
