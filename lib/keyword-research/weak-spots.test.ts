import { describe, expect, it } from "vitest";
import {
  hasWeakSpotInTop,
  type KeywordSerpResult,
  type KeywordSerpStrength,
  weakSpotSummary,
} from "./weak-spots";

function result(position: number, domainRank: number | null, own = false): KeywordSerpResult {
  return {
    domain: `site-${position}.example.com`,
    domainRank,
    own,
    position,
    title: null,
    url: `https://site-${position}.example.com/`,
  };
}
function strength(results: KeywordSerpResult[]): KeywordSerpStrength {
  return { checkedAt: "2026-12-21T10:00:00.000Z", results };
}

describe("weakSpotSummary", () => {
  it("keeps an unchecked keyword apart from one without weak spots", () => {
    expect(weakSpotSummary(undefined, 100)).toBeNull();
    expect(weakSpotSummary(null, 100)).toBeNull();
    expect(weakSpotSummary(strength([result(1, 400)]), 100)).toEqual({
      count: 0,
      firstPosition: null,
      unknownCount: 0,
    });
  });

  it("counts a zero rank as weak and an unknown rank as unknown", () => {
    expect(
      weakSpotSummary(
        strength([result(1, null), result(2, 0), result(3, 99), result(4, 100)]),
        100,
      ),
    ).toEqual({ count: 2, firstPosition: 2, unknownCount: 1 });
  });

  it("never counts the project's own site", () => {
    expect(
      weakSpotSummary(strength([result(1, 5, true), result(2, null, true), result(6, 40)]), 100),
    ).toEqual({ count: 1, firstPosition: 6, unknownCount: 0 });
  });

  it("follows the selected threshold", () => {
    const serp = strength([result(1, 180), result(2, 120)]);
    expect(weakSpotSummary(serp, 100)?.count).toBe(0);
    expect(weakSpotSummary(serp, 150)?.firstPosition).toBe(2);
    expect(weakSpotSummary(serp, 200)?.firstPosition).toBe(1);
  });
});

describe("hasWeakSpotInTop", () => {
  it("includes the boundary position and excludes unchecked keywords", () => {
    const serp = strength([result(1, 500), result(5, 10)]);
    expect(hasWeakSpotInTop(serp, 100, 3)).toBe(false);
    expect(hasWeakSpotInTop(serp, 100, 5)).toBe(true);
    expect(hasWeakSpotInTop(undefined, 100, 10)).toBe(false);
  });
});
