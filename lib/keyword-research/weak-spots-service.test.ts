import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isKeywordWeakSpotsEstimate, type KeywordWeakSpotsOutcome } from "./weak-spots";
import {
  chargedCents,
  connection,
  envelope,
  fakeFetch,
  projectRow,
  rankCalls,
  resetWorld,
  serpCalls,
  serpPage,
  usLocation,
  world,
} from "./weak-spots.test-fixture";
import { type FindKeywordWeakSpotsInput, findKeywordWeakSpots } from "./weak-spots-service";

const mocks = vi.hoisted(() => ({ location: vi.fn(), project: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", async () => ({
  prisma: (await import("./weak-spots.test-fixture")).fakePrisma,
}));
vi.mock("@/lib/provider-lookups/connection-estimate", async () => ({
  requiredConnectionEstimate: (await import("@/lib/provider-lookups/paid-call-estimate"))
    .requiredEstimatedCostCents,
}));
vi.mock("@/lib/provider-usage/byok-evidence-storage", () => ({
  loadByokEvidence: async () => ({
    costCents: "0",
    costMeasurement: "recorded",
    measurementStatus: "recorded",
    quantityMeasurement: "recorded",
    usageQuantity: "1",
  }),
}));
vi.mock("@/lib/action-payment/availability", () => ({
  actionPaymentAvailability: async () => ({}),
}));
vi.mock("./context", async (original) => ({
  ...(await original<typeof import("./context")>()),
  keywordResearchProject: mocks.project,
  researchLocation: mocks.location,
}));
vi.mock("./paid-call", async () => ({
  paidProviderCall: (await import("./weak-spots.test-fixture")).fakePaidProviderCall,
  ProviderLookupSignal: (await import("@/lib/provider-lookups/lookup-failure"))
    .ProviderLookupSignal,
}));

const base = {
  actorId: "owner",
  keywords: ["red shoes", "blue shoes"],
  origin: APP_REQUEST_ORIGIN,
  projectId: "project",
} satisfies FindKeywordWeakSpotsInput;

beforeEach(() => {
  vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
  resetWorld();
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.project.mockImplementation(async (id: string) => projectRow(id));
  mocks.location.mockResolvedValue(usLocation);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function success(outcome: KeywordWeakSpotsOutcome) {
  if (!outcome.ok || isKeywordWeakSpotsEstimate(outcome))
    throw new Error(`Expected a finished check, got ${JSON.stringify(outcome)}`);
  return outcome;
}

async function estimate(input: Partial<FindKeywordWeakSpotsInput> = {}) {
  const outcome = await findKeywordWeakSpots({ ...base, ...input, estimateOnly: true });
  if (!outcome.ok || !isKeywordWeakSpotsEstimate(outcome)) throw new Error("Expected an estimate");
  return outcome;
}

async function pay(input: Partial<FindKeywordWeakSpotsInput> = {}) {
  const quoted = await estimate(input);
  const quoteToken = quoted.payment?.quoteToken;
  if (!quoteToken) throw new Error("Expected a quote");
  const outcome = await findKeywordWeakSpots({
    ...base,
    ...input,
    acceptedPayment: { quoteToken },
    requirePayment: true,
  });
  return { outcome, quoted };
}

const ranksOf = (outcome: KeywordWeakSpotsOutcome) =>
  success(outcome).rows.map((row) => row.serpStrength?.results.map((item) => item.domainRank));

describe("weak spots service", () => {
  it("charges the accepted quote at most and records every request once", async () => {
    const { outcome, quoted } = await pay();
    expect(quoted).toMatchObject({ cachedCount: 0, checkCount: 2, costCents: 2.944 });
    expect(success(outcome)).toMatchObject({
      cachedCount: 0,
      checkedCount: 2,
      costCents: chargedCents(),
      failedCount: 0,
      ranksUnavailable: false,
    });
    // Two pages at 0.2, then one rank request for two hosts and their shared registrable domain.
    expect(world.http).toHaveLength(3);
    expect(rankCalls()[0].body.targets).toEqual([
      "red-shoes.example.org",
      "example.org",
      "blue-shoes.example.org",
    ]);
    expect(world.attempts.map((attempt) => attempt.costCents)).toEqual([0.2, 0.2, 2.4108]);
    expect(chargedCents()).toBeLessThanOrEqual(quoted.costCents);
    expect(world.paidCalls).toEqual([
      { itemCount: 2, requests: 2 },
      { itemCount: 3, requests: undefined },
    ]);
  });

  it("never estimates below the real cost, even when every result needs two targets", async () => {
    const keywords = Array.from({ length: 100 }, (_, index) => `phrase ${index}`);
    world.serp = (keyword) => {
      const id = keyword.replace("phrase ", "");
      return serpPage(Array.from({ length: 10 }, (_, n) => `www.blog.s${id}-${n}.com`.slice(4)));
    };
    const { outcome, quoted } = await pay({ keywords });
    expect(quoted.costCents).toBe(20 + 2 * 6);
    expect(success(outcome).costCents).toBe(quoted.costCents);
    expect(chargedCents()).toBe(quoted.costCents);
    expect(rankCalls().map((call) => (call.body.targets as string[]).length)).toEqual([1000, 1000]);
    expect(success(outcome)).toMatchObject({ checkedCount: 100, ranksUnavailable: false });
  });

  it("reuses a fresh check for free and buys a new one when asked or after seven days", async () => {
    await pay();
    world.http = [];
    const reused = success(await findKeywordWeakSpots({ ...base, requirePayment: true }));
    expect(reused).toMatchObject({ cachedCount: 2, checkedCount: 0, costCents: 0 });
    expect(world.http).toEqual([]);
    expect(await estimate()).toMatchObject({ cachedCount: 2, checkCount: 0, costCents: 0 });

    await pay({ fresh: true });
    expect([serpCalls().length, rankCalls().length]).toEqual([2, 0]);
    vi.setSystemTime(new Date("2026-12-28T12:00:01Z"));
    expect(await estimate()).toMatchObject({ cachedCount: 0, checkCount: 2 });
  });

  it("keeps the other keywords when one fails", async () => {
    world.serp = (keyword) =>
      keyword === "red shoes" ? envelope([], 0, 40501) : serpPage(["example.org"]);
    const { outcome } = await pay();
    expect(success(outcome)).toMatchObject({ cachedCount: 0, checkedCount: 1, failedCount: 1 });
    expect(success(outcome).rows).toMatchObject([
      { keyword: "red shoes", serpStrength: null },
      { keyword: "blue shoes", serpStrength: { results: [{ domainRank: 500 }] } },
    ]);
    expect([...world.checks.values()].map((row) => row.normalizedKeyword)).toEqual(["blue shoes"]);
  });

  it("returns a normal failure when every keyword fails", async () => {
    world.serp = () => envelope([], 0, 40501);
    const { outcome } = await pay();
    expect(outcome).toMatchObject({ ok: false, reason: "provider_error" });
    expect(world.checks.size).toBe(0);
    expect(rankCalls()).toEqual([]);
  });

  it("stops on a billing error, sends nothing more and keeps every paid page", async () => {
    const keywords = Array.from({ length: 30 }, (_, index) => `phrase ${index}`);
    let served = 0;
    world.serp = () => (++served <= 12 ? serpPage(["example.org"]) : envelope([], 0, 40200));
    const { outcome } = await pay({ keywords });
    const result = success(outcome);
    expect(result).toMatchObject({ checkedCount: 12, failedCount: 18, ranksUnavailable: true });
    expect(result.stopped).toMatchObject({ ok: false, reason: "provider_error" });
    expect(result.costCents).toBe(chargedCents());
    expect(world.checks.size).toBe(12);
    expect(serpCalls().length).toBeLessThan(30);
    expect(rankCalls()).toEqual([]);
  });

  it("starts no new page late in the run, and does not charge for the ones it skipped", async () => {
    const keywords = Array.from({ length: 15 }, (_, index) => `phrase ${index}`);
    world.serp = () => {
      vi.setSystemTime(new Date("2026-12-21T12:02:31Z"));
      return serpPage(["example.org"]);
    };
    const { outcome } = await pay({ keywords });
    const { checkedCount, costCents, failedCount } = success(outcome);
    expect(checkedCount).toBe(serpCalls().length);
    expect([checkedCount + failedCount, checkedCount < 15]).toEqual([15, true]);
    expect(costCents).toBe(chargedCents());
  });

  it("counts what a failed rank request cost, and does not call it a stopped run", async () => {
    world.ranks = () => envelope([], 2.4, 40501);
    const result = success((await pay()).outcome);
    expect(result).toMatchObject({ checkedCount: 2, costCents: 2.8, ranksUnavailable: true });
    expect(result.costCents).toBe(chargedCents());
    expect(result.stopped).toBeUndefined();
    expect(result.rows[0].serpStrength?.ranksMissing).toBe(true);
  });

  it("neither prices nor requests a keyword with a search operator", async () => {
    const { outcome, quoted } = await pay({ keywords: ["red shoes", "site:example.com shoes"] });
    expect(quoted).toMatchObject({ checkCount: 1 });
    expect(success(outcome)).toMatchObject({ checkedCount: 1, failedCount: 1 });
    expect(success(outcome).rows[1].serpStrength).toBeNull();
    expect(success(outcome).stopped).toBeUndefined();
    expect(serpCalls()).toHaveLength(1);
    const alone = await pay({ keywords: ["site:example.com shoes"] });
    expect(alone.quoted).toMatchObject({ checkCount: 0, costCents: 0 });
    expect(success(alone.outcome)).toMatchObject({ checkedCount: 0, costCents: 0, failedCount: 1 });
  });

  it("promises the 7 days of a stored page, not the project lookup cache", async () => {
    expect((await estimate()).payment?.cache.windowSeconds).toBe(604_800);
    world.ranks = () => envelope([], 0, 40501);
    await pay();
    // Only ranks are left to buy, and the stored page keeps its age.
    expect((await estimate()).payment?.cache.windowSeconds).toBeNull();
  });

  it("retries only the missing ranks and does not pay for the page again", async () => {
    const answer = world.ranks;
    world.ranks = () => envelope([], 0, 40501);
    const first = success((await pay()).outcome);
    expect(first).toMatchObject({ checkedCount: 2, costCents: 0.4, ranksUnavailable: true });
    expect(ranksOf(first)).toEqual([[null], [null]]);

    vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    world.ranks = answer;
    world.http = [];
    world.attempts = [];
    const { outcome, quoted } = await pay();
    expect(quoted).toMatchObject({ cachedCount: 0, checkCount: 2, costCents: 2.4108 });
    expect(success(outcome)).toMatchObject({ checkedCount: 2, ranksUnavailable: false });
    expect(success(outcome).rows[0].serpStrength?.checkedAt).toBe("2026-12-21T12:00:00.000Z");
    expect(ranksOf(outcome)).toEqual([[500], [500]]);
    expect([serpCalls().length, rankCalls().length, chargedCents()]).toEqual([0, 1, 2.4108]);
  });

  it("does not ask again for a rank the provider does not know", async () => {
    world.serp = () => serpPage(["zero.com", "unknown.com", "blog.known.com", "own.known.com"]);
    const ranks: Record<string, number | null> = {
      "known.com": 700,
      "own.known.com": 9,
      "zero.com": 0,
    };
    world.ranks = (targets) =>
      envelope(
        [{ items: targets.map((target) => ({ rank: ranks[target] ?? null, target })) }],
        2.4,
      );
    const { outcome } = await pay({ keywords: ["red shoes"] });
    // Zero is a value, a missing rank stays null, and a host's own rank beats its parent's.
    expect(ranksOf(outcome)).toEqual([[0, null, 700, 9]]);
    expect(success(outcome).ranksUnavailable).toBe(false);
    expect(await estimate({ keywords: ["red shoes"] })).toMatchObject({ costCents: 0 });
  });

  it("marks the project site and its subdomains with the project domain of today", async () => {
    world.serp = () => serpPage(["example.com", "blog.example.com", "notexample.com"]);
    await pay({ keywords: ["red shoes"] });
    const own = async () =>
      success(
        await findKeywordWeakSpots({ ...base, keywords: ["red shoes"] }),
      ).rows[0].serpStrength?.results.map((item) => item.own);
    expect(await own()).toEqual([true, true, false]);
    world.domain = "notexample.com";
    expect(await own()).toEqual([false, false, true]);
  });

  it("never reads checks or ranks of another project", async () => {
    await pay();
    expect(await estimate({ projectId: "other" })).toMatchObject({ cachedCount: 0, checkCount: 2 });
    world.http = [];
    await pay({ projectId: "other" });
    expect([serpCalls().length, rankCalls().length]).toEqual([2, 1]);
  });

  it("refuses too many keywords, a too small limit, and countries without data", async () => {
    const keywords = Array.from({ length: 101 }, (_, index) => `phrase ${index}`);
    await expect(findKeywordWeakSpots({ ...base, keywords })).rejects.toBeInstanceOf(RangeError);
    expect(await findKeywordWeakSpots({ ...base, maxCostCents: 2 })).toMatchObject({
      estimatedCostCents: 2.944,
      reason: "cost_limit_exceeded",
    });
    expect(await findKeywordWeakSpots({ ...base, requirePayment: true })).toMatchObject({
      reason: "payment_quote_required",
    });
    mocks.location.mockResolvedValue({ key: "XX", value: { ...usLocation.value, gl: "xx" } });
    expect(await findKeywordWeakSpots(base)).toMatchObject({ reason: "unsupported_location" });
    mocks.project.mockResolvedValue(
      projectRow("project", [{ ...connection, provider: "serpapi" }]),
    );
    expect(await findKeywordWeakSpots(base)).toEqual({ ok: false, reason: "no_source" });
    expect(world.http).toEqual([]);
  });
});
