import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import { loadRankTrackerCompetitorCompareData } from "./rank-tracker-competitor-compare";
import {
  compareGap,
  filterRankTrackerRowsByCompare,
  matchesCompareFilter,
  summarizeCompareRows,
  yourKeywordPosition,
} from "./rank-tracker-competitor-compare-model";

function makeLeafRow(
  id: string,
  position: number | null,
  checkId: string | null,
): MarketGridViewRow {
  return {
    id,
    keyword: `kw ${id}`,
    hasRankData: position !== null,
    position: position ?? 0,
    rankQuality: {
      current:
        position !== null
          ? { id: checkId, evidence: "positive", position }
          : checkId
            ? { id: checkId, evidence: "known_absent", position: null }
            : null,
    },
  } as unknown as MarketGridViewRow;
}

describe("rank-tracker competitor compare model", () => {
  it("computes signed rank gaps cleanly", () => {
    expect(compareGap(3, 7)).toBe(4);
    expect(compareGap(8, 2)).toBe(-6);
    expect(compareGap(5, 5)).toBe(0);
    expect(compareGap(null, 4)).toBeNull();
    expect(compareGap(4, null)).toBeNull();
  });

  it("filters and summarizes outranks, rival_only, and you_lead buckets", () => {
    const rowLead = makeLeafRow("kw_lead", 2, "check_1");
    const rowBehind = makeLeafRow("kw_behind", 9, "check_2");
    const rowRivalOnly = makeLeafRow("kw_rival", null, "check_3");
    const rowOos = makeLeafRow("kw_oos", 4, "check_4");
    const comparison = {
      competitor: { publicId: "cmp_1", domain: "rival.com", label: "Rival" },
      factsByKeywordId: {
        kw_lead: { inMarket: true, position: 6, url: "https://rival.com/a" },
        kw_behind: { inMarket: true, position: 3, url: "https://rival.com/b" },
        kw_rival: { inMarket: true, position: 5, url: "https://rival.com/c" },
        kw_oos: { inMarket: false, position: null, url: null },
      },
    };

    expect(yourKeywordPosition(rowLead)).toBe(2);
    expect(yourKeywordPosition(rowRivalOnly)).toBeNull();
    expect(summarizeCompareRows([rowLead, rowBehind, rowRivalOnly, rowOos], comparison)).toEqual({
      total: 4,
      outranks: 2,
      rivalOnly: 1,
      youLead: 1,
    });
    expect(
      filterRankTrackerRowsByCompare(
        [rowLead, rowBehind, rowRivalOnly, rowOos],
        "outranks",
        comparison,
      ).map((r) => r.id),
    ).toEqual(["kw_behind", "kw_rival"]);
    expect(
      filterRankTrackerRowsByCompare(
        [rowLead, rowBehind, rowRivalOnly, rowOos],
        "rival_only",
        comparison,
      ).map((r) => r.id),
    ).toEqual(["kw_rival"]);
    expect(
      filterRankTrackerRowsByCompare(
        [rowLead, rowBehind, rowRivalOnly, rowOos],
        "you_lead",
        comparison,
      ).map((r) => r.id),
    ).toEqual(["kw_lead"]);
    expect(
      matchesCompareFilter("you_lead", 4, { inMarket: false, position: null, url: null }),
    ).toBe(false);
  });
});

describe("loadRankTrackerCompetitorCompareData", () => {
  it("runs zero keyword or check queries when no competitor is selected", async () => {
    const db = {
      competitor: {
        findMany: vi.fn(async () => [
          {
            aliases: [],
            domain: "rival.com",
            excludedNames: [],
            label: "Rival",
            publicId: "cmp_1",
            scopePolicy: "all_markets",
            source: "manual",
            marketOverrides: [],
          },
        ]),
      },
      keyword: { findMany: vi.fn() },
      rankCheck: { findMany: vi.fn() },
    };

    const res = await loadRankTrackerCompetitorCompareData(
      "proj_db_1",
      [makeLeafRow("kw_1", 3, "check_1")],
      null,
      db as never,
    );

    expect(res.comparison).toBeNull();
    expect(res.competitors).toEqual([{ publicId: "cmp_1", domain: "rival.com", label: "Rival" }]);
    expect(db.keyword.findMany).not.toHaveBeenCalled();
    expect(db.rankCheck.findMany).not.toHaveBeenCalled();
  });

  it("extracts ObservationItem matches, falls back to organicRanks, enforces market scope, and aggregates grouped rows", async () => {
    const leaf1 = makeLeafRow("kw_obs", 4, "check_obs");
    const leaf2 = makeLeafRow("kw_legacy", 7, "check_legacy");
    const leaf3 = makeLeafRow("kw_excluded", 5, "check_excl");
    const groupRow = {
      ...makeLeafRow("grp_1", 4, null),
      kind: "group",
      subRows: [leaf1, leaf3],
    } as unknown as MarketGridViewRow;

    const db = {
      competitor: {
        findMany: vi.fn(async () => [
          {
            aliases: [],
            domain: "rival.com",
            excludedNames: [],
            label: "Rival",
            publicId: "cmp_1",
            scopePolicy: "all_markets",
            source: "manual",
            marketOverrides: [{ mode: "excluded", projectMarket: { locationId: "loc_excluded" } }],
          },
        ]),
      },
      keyword: {
        findMany: vi.fn(async () => [
          { publicId: "kw_obs", locationId: "loc_us" },
          { publicId: "kw_legacy", locationId: "loc_us" },
          { publicId: "kw_excluded", locationId: "loc_excluded" },
        ]),
      },
      rankCheck: {
        findMany: vi.fn(async () => [
          {
            publicId: "check_obs",
            organicRanks: null,
            observationRun: {
              items: [
                { domain: "blog.rival.com", rankGroup: 6, url: "https://blog.rival.com/post" },
                { domain: "www.rival.com", rankGroup: 2, url: "https://www.rival.com/landing" },
              ],
            },
          },
          {
            publicId: "check_legacy",
            organicRanks: [{ domain: "sub.rival.com", position: 5 }],
            observationRun: null,
          },
          {
            publicId: "check_excl",
            organicRanks: [{ domain: "rival.com", position: 1 }],
            observationRun: null,
          },
        ]),
      },
    };

    const res = await loadRankTrackerCompetitorCompareData(
      "proj_db_1",
      [groupRow, leaf2],
      "cmp_1",
      db as never,
    );

    expect(res.comparison?.factsByKeywordId).toEqual({
      kw_obs: { inMarket: true, position: 2, url: "https://www.rival.com/landing" },
      kw_excluded: { inMarket: false, position: null, url: null },
      grp_1: { inMarket: true, position: 2, url: "https://www.rival.com/landing" },
      kw_legacy: { inMarket: true, position: 5, url: null },
    });
  });
});
