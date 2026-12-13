import { describe, expect, it } from "vitest";
import {
  aiSearchPerDay,
  aiSearchPeriod,
  aiSearchSurface,
  aiSearchWindow,
  classifyAiSignal,
  shareOfWebClicks,
  shareOfWebMetric,
  totalsOf,
} from "./ai-search-model";

describe("AI Search windows", () => {
  it.each([7, 28, 90] as const)("accepts the %i-day finalized preset", (days) => {
    expect(aiSearchPeriod([String(days), "1"])).toBe(days);
  });

  it("uses the default for unsupported periods and surfaces", () => {
    expect(aiSearchPeriod("1")).toBe(28);
    expect(aiSearchSurface("image")).toBe("web");
    expect(aiSearchSurface(["discover", "web"])).toBe("discover");
  });

  it("ends on the latest finalized day and compares equivalent blocks", () => {
    expect(aiSearchWindow("2026-07-04", 7)).toEqual({
      current: { start: "2026-06-28", end: "2026-07-04" },
      previous: { start: "2026-06-21", end: "2026-06-27" },
    });
  });

  it("clips to the availability floor and skips truncated comparisons", () => {
    expect(aiSearchWindow("2026-06-02", 90)).toEqual({
      current: { start: "2026-05-18", end: "2026-06-02" },
      previous: null,
    });
    expect(aiSearchWindow("2026-05-27", 7).previous).toBeNull();
    expect(aiSearchWindow("2026-05-31", 7).previous).toEqual({
      start: "2026-05-18",
      end: "2026-05-24",
    });
  });
});

describe("AI Search metrics", () => {
  it("uses the same overlapping dates for both AI and Web Search", () => {
    const ai = [
      { clicks: 4, dateKey: "2026-06-01", impressions: 20 },
      { clicks: 50, dateKey: "2026-06-02", impressions: 100 },
    ];
    const web = [
      { clicks: 20, dateKey: "2026-06-01", impressions: 200 },
      { clicks: 80, dateKey: "2026-06-03", impressions: 800 },
    ];
    expect(shareOfWebClicks(ai, web)).toBe(0.2);
    expect(shareOfWebMetric(ai, web, "impressions")).toBe(0.1);
    expect(shareOfWebClicks(ai.slice(1), web)).toBeNull();
    expect(shareOfWebClicks(ai, [{ ...web[0], clicks: 0 }])).toBeNull();
    expect(shareOfWebClicks(ai, [{ ...web[0], clicks: 3 }])).toBe(1);
  });

  it("keeps a finalized day with zero traffic distinct from an unimported day", () => {
    expect(
      aiSearchPerDay(
        { start: "2026-06-01", end: "2026-06-03" },
        [{ clicks: 0, dateKey: "2026-06-02", impressions: 10 }],
        new Set(["2026-06-01", "2026-06-02"]),
      ),
    ).toEqual([
      { clicks: 0, dateKey: "2026-06-01", impressions: 0 },
      { clicks: 0, dateKey: "2026-06-02", impressions: 10 },
      { clicks: null, dateKey: "2026-06-03", impressions: null },
    ]);
    expect(totalsOf([])).toEqual({ clicks: 0, ctr: null, impressions: 0 });
    expect(totalsOf([{ clicks: 0, impressions: 10 }]).ctr).toBe(0);
    expect(
      totalsOf([
        { clicks: 1, impressions: 2 },
        { clicks: 1, impressions: 8 },
      ]).ctr,
    ).toBe(0.2);
  });
});

describe("AI Search page signals", () => {
  it.each([
    [5, 0, 10, null, "dropping"],
    [6, 0, 10, null, null],
    [0, 0, 9, null, null],
    [15, 0, 10, null, "rising"],
    [14, 0, 10, null, null],
    [10, 0, 0, null, "rising"],
    [9, 0, 0, null, null],
    [10, 0, null, null, null],
    [4, 100, null, 0.1, "low_ctr"],
    [4, 99, null, 0.1, null],
    [5, 100, null, 0.1, null],
  ] as const)(
    "classifies %i clicks, %i impressions, %i previous clicks and site CTR %s as %s",
    (clicks, impressions, previousClicks, siteCtr, signal) => {
      expect(classifyAiSignal({ clicks, impressions, previousClicks, siteCtr })).toBe(signal);
    },
  );
});
