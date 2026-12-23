import { describe, expect, it } from "vitest";
import type { GroupedResearchRow } from "./grouping";
import {
  activeResearchFilterCount,
  applyResearchFilters,
  difficultyBucket,
  emptyResearchFilters,
} from "./view-model";

function row(overrides: Partial<GroupedResearchRow> = {}): GroupedResearchRow {
  const value = {
    alreadySaved: false,
    alreadyTracked: false,
    competition: null,
    cpcCents: null,
    difficulty: 20,
    intent: "commercial" as const,
    keyword: "rank tracker",
    monthlyTrend: [],
    searchVolume: 500,
    source: "related" as const,
    ...overrides,
  };
  return { ...value, variants: [value] };
}

describe("keyword research view model", () => {
  it("maps difficulty values to shared buckets", () => {
    expect([difficultyBucket(20), difficultyBucket(50), difficultyBucket(90)]).toEqual([
      "easy",
      "medium",
      "hard",
    ]);
  });

  it("applies independent research facets and counts active filters", () => {
    const filters = {
      ...emptyResearchFilters,
      difficulty: ["easy" as const],
      hideTracked: true,
      intents: ["commercial"],
      minVolume: 100,
      sources: ["related"],
    };
    expect(activeResearchFilterCount(filters)).toBe(5);
    expect(
      applyResearchFilters([row(), row({ alreadyTracked: true, keyword: "tracked" })], filters),
    ).toHaveLength(1);
  });
});

it("filters the full keyword text case-insensitively together with metric filters", () => {
  const rows = [
    row({ keyword: "Best Rank Tracker", difficulty: 12 }),
    row({ keyword: "Rank checker", difficulty: 80 }),
    row({ keyword: "Backlinks", difficulty: 12 }),
  ];
  expect(
    applyResearchFilters(rows, {
      ...emptyResearchFilters,
      query: " RANK ",
      difficulty: ["easy"],
    }).map((row) => row.keyword),
  ).toEqual(["Best Rank Tracker"]);
  expect(applyResearchFilters(rows, { ...emptyResearchFilters, query: "missing" })).toEqual([]);
  expect(applyResearchFilters(rows, { ...emptyResearchFilters, query: "  " })).toHaveLength(3);
});

it("counts only the top filter and tests checked competitors at the selected threshold", () => {
  const result = {
    domain: "example.org",
    position: 4,
    domainRank: 100,
    own: false,
    title: null,
    url: null,
  };
  const checked = row({
    serpStrength: {
      checkedAt: "2026-12-07T00:00:00Z",
      results: [
        result,
        { ...result, position: 1, own: true, domainRank: 0 },
        { ...result, position: 2, domainRank: null },
      ],
    },
  });
  const rows = [row(), checked];
  const filters = { ...emptyResearchFilters, weakSpotThreshold: 150 as const };
  expect(activeResearchFilterCount(filters)).toBe(0);
  expect(activeResearchFilterCount({ ...filters, weakSpotTop: 5 })).toBe(1);
  expect(applyResearchFilters(rows, { ...filters, weakSpotTop: 3 })).toEqual([]);
  expect(applyResearchFilters(rows, { ...filters, weakSpotTop: 5 })).toEqual([checked]);
  expect(applyResearchFilters(rows, { ...emptyResearchFilters, weakSpotTop: 10 })).toEqual([]);
});
