import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isKeywordWeakSpotsEstimate, type KeywordWeakSpotsOutcome } from "./weak-spots";
import {
  fakeFetch,
  projectRow,
  rankCalls,
  resetWorld,
  serpCalls,
  usLocation,
  world,
} from "./weak-spots.test-fixture";
import { type FindKeywordWeakSpotsInput, findKeywordWeakSpots } from "./weak-spots-service";

const mocks = vi.hoisted(() => ({ location: vi.fn(), project: vi.fn(), redis: vi.fn() }));
vi.mock("@/lib/redis/redis", () => ({ getRedisClient: mocks.redis, redisConfigured: () => true }));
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

const locks = new Map<string, string>();
const redis = {
  eval: async (_script: string, input: { arguments: string[]; keys: string[] }) => {
    const owned = locks.get(input.keys[0]) === input.arguments[0];
    if (owned) locks.delete(input.keys[0]);
    return owned ? 1 : 0;
  },
  pTTL: async () => 90_000,
  set: async (key: string, token: string) => {
    if (locks.has(key)) return null;
    locks.set(key, token);
    return "OK";
  },
};

describe("weak spots coordination", () => {
  beforeEach(() => {
    locks.clear();
    mocks.redis.mockResolvedValue(redis);
  });

  it("buys overlapping keywords once when two people ask at the same time", async () => {
    const [first, second] = await Promise.all([
      pay(),
      pay({ keywords: ["blue shoes", "green shoes"] }),
    ]);
    const outcomes = [success(first.outcome), success(second.outcome)];
    expect(outcomes.map((outcome) => outcome.failedCount)).toEqual([0, 0]);
    expect(outcomes.map((outcome) => outcome.checkedCount).sort()).toEqual([1, 2]);
    expect(
      serpCalls()
        .map((call) => call.body.keyword)
        .sort(),
    ).toEqual(["blue shoes", "green shoes", "red shoes"]);
    expect(rankCalls()).toHaveLength(2);
    expect(locks.size).toBe(0);
  });

  it("reports a running check instead of paying for a second new page", async () => {
    locks.set("ws:v1:project:US:en:red shoes:lock", "another run");
    const outcome = await findKeywordWeakSpots({ ...base, fresh: true });
    expect(outcome).toEqual({ ok: false, reason: "in_progress", resetAt: Date.now() + 90_000 });
    expect(world.http).toEqual([]);
    // The keyword it had already locked is free again.
    expect([...locks.values()]).toEqual(["another run"]);
  }, 20_000);

  it("releases every lock after a failed run and works without the lock store", async () => {
    world.serp = () => {
      throw new Error("connection reset");
    };
    expect((await pay()).outcome.ok).toBe(false);
    expect(locks.size).toBe(0);
    resetWorld();
    mocks.redis.mockRejectedValue(new Error("offline"));
    expect(success((await pay()).outcome)).toMatchObject({ checkedCount: 2 });
  });
});
