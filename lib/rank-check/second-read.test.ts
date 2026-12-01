import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  bestRankRead,
  MAX_RANK_READS_PER_CHECK,
  maxRankCheckCostCents,
  needsSecondRead,
  rankCheckMaxReads,
  readRankWithSecondRead,
} from "./second-read";

type Read = { position: number | null; label: string };
const read = (position: number | null, label: string): Read => ({ position, label });

function reader(...results: Array<Read | Error>) {
  const queue = [...results];
  return vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error("No further read was expected");
    if (next instanceof Error) throw next;
    return next;
  });
}

function options(overrides: Partial<Parameters<typeof readRankWithSecondRead<Read>>[0]> = {}) {
  return {
    maxReads: MAX_RANK_READS_PER_CHECK,
    previousPosition: 4,
    repeatAfterFailure: () => false,
    beforeSecondRead: async () => true,
    classifySecondReadFailure: () => "failed" as const,
    ...overrides,
  };
}

describe("second read trigger", () => {
  it.each([
    { previousPosition: 4, position: null, maxReads: 2, expected: true },
    { previousPosition: null, position: null, maxReads: 2, expected: false },
    { previousPosition: 4, position: 9, maxReads: 2, expected: false },
    { previousPosition: null, position: 9, maxReads: 2, expected: false },
    { previousPosition: 4, position: null, maxReads: 1, expected: false },
  ])(
    "previous $previousPosition, now $position, $maxReads read(s) allowed: $expected",
    ({ expected, ...input }) => {
      expect(needsSecondRead(input)).toBe(expected);
    },
  );

  it("allows two reads for every DataForSEO check, and one when restoration is off", () => {
    expect(rankCheckMaxReads({ provider: "dataforseo", hosted: false })).toBe(2);
    expect(rankCheckMaxReads({ provider: "dataforseo", hosted: true })).toBe(2);
    expect(
      rankCheckMaxReads({
        provider: "dataforseo",
        hosted: false,
        restoreAlteredSerpResults: false,
      }),
    ).toBe(1);
    expect(
      rankCheckMaxReads({
        provider: "dataforseo",
        hosted: true,
        restoreAlteredSerpResults: false,
      }),
    ).toBe(1);
    expect(rankCheckMaxReads({ provider: "serpapi", hosted: false })).toBe(1);
  });

  it("prices the maximum as every allowed read at the price of one", () => {
    expect(maxRankCheckCostCents(0.4, 2)).toBe(0.8);
    expect(maxRankCheckCostCents(0.4, 1)).toBe(0.4);
    expect(maxRankCheckCostCents(null, 2)).toBeNull();
  });
});

describe("best position wins", () => {
  it.each([
    [null, 6, "second"],
    [7, 3, "second"],
    [3, 7, "first"],
    [5, 5, "first"],
    [5, null, "first"],
    [null, null, "first"],
  ] as const)("first %s, second %s: %s read stands", (first, second, winner) => {
    expect(bestRankRead(read(first, "first"), read(second, "second")).label).toBe(winner);
  });
});

describe("readRankWithSecondRead", () => {
  it("reads once more when a keyword that ranked before is missing, and keeps the found position", async () => {
    const fetch = reader(read(null, "first"), read(6, "second"));
    const outcome = await readRankWithSecondRead({ read: fetch, ...options() });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(outcome.rank.label).toBe("second");
    expect(outcome.reads).toEqual({
      reason: "missing_after_ranked",
      secondRead: "completed",
      positions: [null, 6],
    });
  });

  it("reports a keyword missing in both reads as missing, after exactly two reads", async () => {
    const fetch = reader(read(null, "first"), read(null, "second"));
    const outcome = await readRankWithSecondRead({ read: fetch, ...options() });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(outcome.rank).toMatchObject({ position: null, label: "first" });
    expect(outcome.reads?.positions).toEqual([null, null]);
  });

  it.each([
    ["the keyword still ranks", options(), read(8, "first")],
    ["the keyword never ranked", options({ previousPosition: null }), read(null, "first")],
    ["only one read is allowed", options({ maxReads: 1 }), read(null, "first")],
    [
      "the local request gate refuses another request",
      options({ beforeSecondRead: async () => false }),
      read(null, "first"),
    ],
  ])("does not read again when %s", async (_label, config, first) => {
    const fetch = reader(first);
    const outcome = await readRankWithSecondRead({ read: fetch, ...config });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ rank: first, reads: null });
  });

  it("reads once more when the first read returned no results", async () => {
    const fetch = reader(new Error("no results"), read(2, "second"));
    const outcome = await readRankWithSecondRead({
      read: fetch,
      ...options({ previousPosition: null, repeatAfterFailure: () => true }),
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(outcome.rank.label).toBe("second");
    expect(outcome.reads).toEqual({
      reason: "no_results",
      secondRead: "completed",
      positions: [null, 2],
    });
  });

  it("never reads a third time: a second failure is the check's failure", async () => {
    const second = new Error("still no results");
    const fetch = reader(new Error("no results"), second);
    await expect(
      readRankWithSecondRead({ read: fetch, ...options({ repeatAfterFailure: () => true }) }),
    ).rejects.toBe(second);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["the failure may not be repeated", options()],
    ["only one read is allowed", options({ maxReads: 1, repeatAfterFailure: () => true })],
    [
      "the local request gate refuses another request",
      options({ repeatAfterFailure: () => true, beforeSecondRead: async () => false }),
    ],
  ])("fails with the first error when %s", async (_label, config) => {
    const first = new Error("no results");
    const fetch = reader(first);
    await expect(readRankWithSecondRead({ read: fetch, ...config })).rejects.toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the first read when the second fails at a known charge", async () => {
    const fetch = reader(read(null, "first"), new Error("provider failed"));
    const outcome = await readRankWithSecondRead({ read: fetch, ...options() });
    expect(outcome.rank.label).toBe("first");
    expect(outcome.reads).toEqual({
      reason: "missing_after_ranked",
      secondRead: "failed",
      positions: [null, null],
    });
  });

  it("keeps the first read, unmarked, when the second was refused before it was sent", async () => {
    const fetch = reader(read(null, "first"), new Error("over the accepted quote"));
    const outcome = await readRankWithSecondRead({
      read: fetch,
      ...options({ classifySecondReadFailure: () => "not_sent" }),
    });
    expect(outcome).toEqual({ rank: read(null, "first"), reads: null });
  });

  it("fails the check when the second read's charge is unknown", async () => {
    const unknown = new Error("usage unconfirmed");
    const fetch = reader(read(null, "first"), unknown);
    await expect(
      readRankWithSecondRead({
        read: fetch,
        ...options({ classifySecondReadFailure: () => "fatal" }),
      }),
    ).rejects.toBe(unknown);
  });
});
