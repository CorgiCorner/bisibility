import { LIST_PROVIDER_RATE_CONTEXT } from "@/lib/provider-rates/resolver";
import { testOwnAdmission } from "@/lib/provider-usage/byok-test-evidence";
import { byokTestJournal } from "@/lib/provider-usage/byok-test-journal";
import { requestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import { assertProviderCostLimit } from "@/lib/providers/cost-limit";
import type { SerpProvider, SerpRankResult } from "@/lib/providers/types";
import { readObservedResponse } from "@/lib/providers/usage";
import { decimalQuantity } from "@usagekit/providers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {},
  inline: vi.fn(() => true),
  gate: vi.fn(async () => ({ success: true, accountKey: "account_1" })),
  cooldown: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/provider-usage/admission-extension", async () => {
  const { testOwnAdmission } = await import("@/lib/provider-usage/byok-test-evidence");
  return { ownAdmission: testOwnAdmission };
});
vi.mock("./runner-definition", () => ({
  prepareRunnerDefinition: async (input: unknown) => ({ input, definition: null }),
}));
vi.mock("./inline-execution", () => ({ inlineRankCheckExecutionEnabled: mocks.inline }));
vi.mock("@/lib/operations/access-extension", () => ({
  assertOperationAccess: vi.fn(),
  assertOperationAccessInTransaction: vi.fn(),
}));
vi.mock("@/lib/providers/rate-limit", () => ({
  consumeProviderLimit: mocks.gate,
  writeCooldown: mocks.cooldown,
}));

import { buildProviderTag, providerTagForRead } from "@/lib/provider-usage/tag";
import { estimatedRankCheckCostCents } from "./default-cost";
import { runCheck } from "./runner";
import { runnerSecondRead } from "./runner-second-read";

const DEPTH = 10;
/** List price of one read, which is also what each fixture response is billed. */
const READ_CENTS = listPriceOfOneRead();
function listPriceOfOneRead(): number {
  const cents = estimatedRankCheckCostCents("dataforseo", DEPTH, null, LIST_PROVIDER_RATE_CONTEXT);
  if (cents === null || cents <= 0) throw new Error("Fixture needs a list price for one read");
  return cents;
}

type Step =
  | { position: number | null; costCents?: number }
  | { fail: string; costCents: number }
  | { unconfirmed: true };

let ledger: ReturnType<typeof byokTestJournal>;
const reserve = testOwnAdmission.reserve.getMockImplementation();
const requests = vi.fn();

beforeEach(() => {
  ledger = byokTestJournal("dataforseo");
  Object.assign(mocks.db, ledger.db);
  mocks.inline.mockReturnValue(true);
});
afterEach(() => {
  vi.clearAllMocks();
  if (reserve) testOwnAdmission.reserve.mockImplementation(reserve);
});

/** Each read is one metered provider request, answered by the next scripted step. */
function provider(...steps: Step[]): SerpProvider {
  const queue = [...steps];
  return {
    id: "dataforseo",
    label: "Fixture",
    testConnection: vi.fn(),
    fetchRank: vi.fn(async ({ credentials }): Promise<SerpRankResult> => {
      const step = queue.shift();
      if (!step) throw new Error("No further read was expected");
      if ("unconfirmed" in step) {
        await credentials?.usageObserver?.begin();
        throw new Error("Unconfirmed paid request");
      }
      const costCents = step.costCents ?? READ_CENTS;
      await readObservedResponse({
        observer: credentials?.usageObserver,
        request: async () => {
          requests();
          return new Response("{}");
        },
        measure: () => ({ cached: false, failed: "fail" in step, costCents, quantity: 1 }),
      });
      if ("fail" in step) throw new Error(step.fail);
      return {
        billingUnits: 1,
        checkedAt: new Date("2026-11-19T10:00:00.000Z"),
        costCents,
        position: step.position,
        rankingUrl: step.position === null ? null : `https://example.com/at-${step.position}`,
      };
    }),
  };
}

function check(
  serp: SerpProvider,
  options: {
    previousPosition?: number | null;
    maxCostCents?: number;
    restoreAlteredSerpResults?: boolean;
    tag?: string;
  } = {},
) {
  return runCheck({
    connection: {
      id: "connection_1",
      provider: "dataforseo",
      credentials: { login: "fixture", password: "fixture" },
    },
    depth: DEPTH,
    keyword: {
      id: "keyword_1",
      text: "fixture",
      domain: "example.com",
      device: "desktop",
      location: {
        gl: "us",
        hl: "en",
        primaryGeoCode: null,
        primaryGeoName: "United States",
        secondaryGeoName: "United States",
      },
    },
    previousPosition: "previousPosition" in options ? options.previousPosition : 4,
    projectId: "project_1",
    provider: serp,
    schedule: { frequency: "manual" },
    providerUsage: {
      context: {
        correlationId: "second-read",
        projectId: "project_1",
        feature: "rank_check",
        source: "app",
        trigger: "manual",
      },
      tag: options.tag ?? "fixture",
    },
    ...(options.restoreAlteredSerpResults === undefined
      ? {}
      : { restoreAlteredSerpResults: options.restoreAlteredSerpResults }),
    ...(options.maxCostCents === undefined
      ? {}
      : {
          payment: {
            operationKey: "rank-check:check_1",
            snapshot: { credentialSource: "own" as const, credentialsEncrypted: null },
            guard: { lockBusiness: async () => {}, assertRequest: async () => {} },
            costLimit: requestCostLimit(options.maxCostCents),
            record: async () => {},
          },
        }),
  });
}

/** Admission as production enforces it: no request above what is left of the accepted quote. */
function enforceAcceptedQuote() {
  testOwnAdmission.reserve.mockImplementation(async (tx, inputs) => {
    for (const input of inputs)
      assertProviderCostLimit([decimalQuantity(String(READ_CENTS), "cents")], input.maxCostCents);
    if (!reserve) throw new Error("Admission fixture is unavailable");
    return reserve(tx, inputs);
  });
}

describe("second read of an inline own-key check", () => {
  it("reads a keyword that ranked before and is missing now once more; the found position wins", async () => {
    const serp = provider({ position: null }, { position: 6 });
    const result = await check(serp);
    expect(serp.fetchRank).toHaveBeenCalledTimes(2);
    expect(vi.mocked(serp.fetchRank).mock.calls.map((call) => call[0].tag)).toEqual([
      "fixture",
      "fixture;r=2",
    ]);
    expect(mocks.gate).toHaveBeenCalledTimes(2);
    expect(result.rankCheck).toMatchObject({
      position: 6,
      rankingUrl: "https://example.com/at-6",
      previousPosition: 4,
      costCents: READ_CENTS * 2,
      billingUnits: 2,
      raw: {
        rank_reads: {
          reason: "missing_after_ranked",
          secondRead: "completed",
          positions: [null, 6],
        },
      },
    });
    expect(result.providerCostCents).toBe(READ_CENTS * 2);
    expect(ledger.rows.map((row) => row.measurementStatus)).toEqual(["recorded", "recorded"]);
  });

  it("reports a keyword missing in both reads as missing, at the cost of two reads", async () => {
    const serp = provider({ position: null }, { position: null });
    const result = await check(serp);
    expect(serp.fetchRank).toHaveBeenCalledTimes(2);
    expect(result.rankCheck).toMatchObject({ position: null, costCents: READ_CENTS * 2 });
  });

  it.each([
    ["the keyword still ranks", { position: 5 }, { previousPosition: 4 }],
    ["the keyword never ranked", { position: null }, { previousPosition: null }],
  ] as const)("reads once when %s", async (_label, step, options) => {
    const serp = provider(step);
    const result = await check(serp, options);
    expect(serp.fetchRank).toHaveBeenCalledTimes(1);
    expect(result.rankCheck).toMatchObject({ position: step.position, costCents: READ_CENTS });
    expect(result.rankCheck.raw).toBeNull();
    expect(ledger.rows).toHaveLength(1);
  });

  it("reads again when the keyword is missing, including a queued deployment", async () => {
    mocks.inline.mockReturnValue(false);
    const serp = provider({ position: null }, { position: null });
    const result = await check(serp);
    expect(serp.fetchRank).toHaveBeenCalledTimes(2);
    expect(result.rankCheck).toMatchObject({ position: null, costCents: READ_CENTS * 2 });
  });

  it("reads once more when the first read returned no results", async () => {
    const serp = provider(
      { fail: "DataForSEO returned no results", costCents: 0 },
      { position: 3 },
    );
    const result = await check(serp, { previousPosition: null });
    expect(serp.fetchRank).toHaveBeenCalledTimes(2);
    expect(result.rankCheck).toMatchObject({
      position: 3,
      costCents: READ_CENTS,
      raw: { rank_reads: { reason: "no_results", positions: [null, 3] } },
    });
    expect(ledger.rows).toHaveLength(2);
  });

  it("never follows a request with an unknown charge by another one", async () => {
    const serp = provider({ unconfirmed: true }, { position: 3 });
    await expect(check(serp)).rejects.toMatchObject({ name: "ProviderUsagePersistenceError" });
    expect(serp.fetchRank).toHaveBeenCalledTimes(1);
  });

  it("does not repeat a rate-limited read", async () => {
    const serp = provider({ fail: "HTTP 429 Too Many Requests", costCents: 0 }, { position: 3 });
    await expect(check(serp)).rejects.toMatchObject({ code: "provider_rate_limited" });
    expect(serp.fetchRank).toHaveBeenCalledTimes(1);
  });

  it("keeps the first read and both charges when the second read fails", async () => {
    const serp = provider({ position: null }, { fail: "Unusable response", costCents: READ_CENTS });
    const result = await check(serp);
    expect(result.rankCheck).toMatchObject({
      position: null,
      costCents: READ_CENTS * 2,
      raw: { rank_reads: { secondRead: "failed" } },
    });
  });

  it("sends the second read with a ;r=2 tag and leaves the first tag unchanged", async () => {
    const tag = buildProviderTag({
      context: {
        correlationId: "second-read",
        feature: "rank_check",
        projectId: "p".repeat(64),
        source: "app",
        trigger: "manual",
      },
      credentialSource: "own",
      instanceSlug: "b",
      stage: "dev",
    });
    const serp = provider({ position: null }, { position: 6 });
    await check(serp, { tag });
    const calls = vi.mocked(serp.fetchRank).mock.calls;
    expect(calls[0]?.[0].tag).toBe(tag);
    expect(calls[0]?.[0].attribution?.tag).toBe(tag);
    expect(calls[1]?.[0].tag).toBe(providerTagForRead(tag, 2));
    expect(calls[1]?.[0].tag?.endsWith(";r=2")).toBe(true);
    expect(calls[1]?.[0].tag).not.toBe(tag);
    expect(calls[1]?.[0].attribution?.tag).toBe(calls[1]?.[0].tag);
    expect(Buffer.byteLength(calls[1]?.[0].tag ?? "", "utf8")).toBeLessThanOrEqual(255);
  });

  it("keeps the only read's tag when the project turns the second read off", async () => {
    const serp = provider({ position: null }, { position: 6 });
    const result = await check(serp, { restoreAlteredSerpResults: false });
    expect(serp.fetchRank).toHaveBeenCalledTimes(1);
    expect(vi.mocked(serp.fetchRank).mock.calls[0]?.[0].tag).toBe("fixture");
    expect(result.rankCheck).toMatchObject({ position: null, costCents: READ_CENTS });
    expect(result.rankCheck.raw).toBeNull();
  });

  it("stops at the first read when the local request gate has no room for another", async () => {
    mocks.gate
      .mockResolvedValueOnce({ success: true, accountKey: "account_1" })
      .mockResolvedValueOnce({ success: false, accountKey: "account_1" });
    const serp = provider({ position: null }, { position: 6 });
    const result = await check(serp);
    expect(serp.fetchRank).toHaveBeenCalledTimes(1);
    expect(result.rankCheck.position).toBeNull();
  });
});

describe("hosted second read", () => {
  const credentials = { login: "fixture", password: "fixture" };

  it("follows a Credits execution whose latest charge is known and stops when it is not", () => {
    const known = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      journal: null,
      execution: { lastRequestCostCents: 0.4 },
      credentials,
    });
    expect(known.options.maxReads).toBe(2);
    expect(known.options.classifySecondReadFailure(new Error("lost"))).toBe("failed");

    const unknown = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      journal: null,
      execution: { lastRequestCostCents: null },
      credentials,
    });
    expect(unknown.options.maxReads).toBe(2);
    expect(unknown.options.classifySecondReadFailure(new Error("lost"))).toBe("fatal");

    const missing = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      journal: null,
      execution: {},
      credentials,
    });
    expect(missing.options.classifySecondReadFailure(new Error("lost"))).toBe("fatal");

    const unpaid = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      journal: null,
      execution: null,
      credentials,
    });
    expect(unpaid.options.maxReads).toBe(1);

    const off = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      restoreAlteredSerpResults: false,
      journal: null,
      execution: { lastRequestCostCents: 0.4 },
      credentials,
    });
    expect(off.options.maxReads).toBe(1);
  });

  it("never triggers a second read after a provider_validation or unresolved redirect failure", async () => {
    const { ProviderCallError } = await import("@/lib/providers/call-error");
    const { UnresolvedRedirectError } = await import(
      "@/lib/providers/serp/unresolved-redirect-error"
    );
    const secondRead = runnerSecondRead({
      provider: "dataforseo",
      hosted: true,
      journal: null,
      execution: { lastRequestCostCents: 0.4 },
      credentials,
    });
    expect(
      secondRead.options.repeatAfterFailure(
        new ProviderCallError("Invalid Field", 0, "provider_validation"),
      ),
    ).toBe(false);
    expect(secondRead.options.repeatAfterFailure(new UnresolvedRedirectError(0.4))).toBe(false);
    expect(
      secondRead.options.repeatAfterFailure(
        new ProviderCallError("Transient", 0.4, "provider_transient"),
      ),
    ).toBe(true);
  });
});

describe("a check never costs more than its accepted quote", () => {
  it("sends the second read when the quote covers two reads", async () => {
    enforceAcceptedQuote();
    const serp = provider({ position: null }, { position: 6 });
    const result = await check(serp, { maxCostCents: READ_CENTS * 2 });
    expect(requests).toHaveBeenCalledTimes(2);
    expect(result.rankCheck).toMatchObject({ position: 6, costCents: READ_CENTS * 2 });
  });

  it("refuses the second read before it is sent when the quote covers one read", async () => {
    enforceAcceptedQuote();
    const serp = provider({ position: null }, { position: 6 });
    const result = await check(serp, { maxCostCents: READ_CENTS });
    expect(serp.fetchRank).toHaveBeenCalledTimes(2);
    expect(requests).toHaveBeenCalledTimes(1);
    expect(result.rankCheck).toMatchObject({ position: null, costCents: READ_CENTS });
    expect(result.rankCheck.raw).toBeNull();
    expect(ledger.rows.filter((row) => !row.discarded)).toHaveLength(1);
  });
});
