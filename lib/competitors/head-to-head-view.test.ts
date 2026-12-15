import { describe, expect, it } from "vitest";
import { buildCompetitorMarket, emptyCompetitorFilter } from "./competitor-market-model";
import { buildGapUrlWithFilters, parseGapPreset, projectHeadToHeadRows } from "./head-to-head-view";
import type { CompetitorMarketData } from "./types";
import {
  competitorWorkspaceHref,
  defaultCompetitorTab,
  parseCompetitorTab,
} from "./workspace-navigation";

function buildFixture(): ReturnType<typeof buildCompetitorMarket> {
  const columns = [
    { domain: "example.com", kind: "You" as const, label: "You" },
    { domain: "c1.io", id: "cmp_1", kind: "Managed" as const, label: "C1" },
    { domain: "c2.io", id: "cmp_2", kind: "Managed" as const, label: "C2" },
    { domain: "c3.io", id: "cmp_3", kind: "Managed" as const, label: "C3" },
    { domain: "c4.io", id: "cmp_4", kind: "Managed" as const, label: "C4" },
  ];
  const data = {
    allColumns: columns,
    competitorCount: 4,
    device: "desktop",
    engine: "google",
    key: "us::desktop::google",
    languageLabel: "English",
    location: "United States",
    locationId: "us",
    locationKind: "country",
    observations: [
      {
        checkedAt: "2026-12-10T10:00:00.000Z",
        completed: true,
        id: "kw_hidden_missing",
        keyword: "hidden missing",
        quality: {
          "example.com": { evidence: "known_absent", freshness: "fresh", reason: null },
        },
        ranked: true,
        ranks: { "example.com": null, "c1.io": null, "c2.io": null, "c3.io": null, "c4.io": 2 },
        tags: ["gap"],
        volume: 1200,
      },
      {
        checkedAt: "2026-12-11T10:00:00.000Z",
        completed: true,
        id: "kw_quick_win",
        keyword: "quick win phrase",
        ranked: true,
        ranks: { "example.com": 8, "c1.io": 2, "c2.io": 12, "c3.io": null, "c4.io": null },
        tags: ["core"],
        volume: 900,
      },
      {
        checkedAt: "2026-12-12T10:00:00.000Z",
        completed: true,
        id: "kw_win_for_c2",
        keyword: "beat c2 behind c1",
        ranked: true,
        ranks: { "example.com": 5, "c1.io": 3, "c2.io": 10, "c3.io": null, "c4.io": null },
        tags: [],
        volume: null,
      },
      {
        checkedAt: "2026-12-09T10:00:00.000Z",
        completed: true,
        id: "kw_unproven",
        keyword: "unproven absence",
        quality: {
          "example.com": {
            evidence: "unknown",
            freshness: "fresh",
            reason: "unproven_absence",
          },
        },
        ranked: true,
        ranks: { "example.com": null, "c1.io": 4, "c2.io": null, "c3.io": null, "c4.io": null },
        tags: [],
        volume: 300,
      },
    ],
    tags: ["core", "gap"],
    trackedKeywordCount: 4,
  } satisfies CompetitorMarketData;
  return buildCompetitorMarket(data, emptyCompetitorFilter);
}

describe("head-to-head model & view", () => {
  it("computes best rival, outcomes, and summary across all competitors including hidden 4th+ columns", () => {
    const market = buildFixture();
    expect(market.summary).toMatchObject({
      losingCount: 2,
      missingCount: 1,
      quickWinCount: 2,
      sharedWithYouCount: 2,
      winningCount: 0,
    });
    const hiddenRow = market.rows.find((row) => row.id === "kw_hidden_missing");
    expect(hiddenRow).toMatchObject({
      bestCompetitorDomain: "c4.io",
      bestCompetitorRank: 2,
      outcome: "missing",
    });
    const unprovenRow = market.rows.find((row) => row.id === "kw_unproven");
    expect(unprovenRow?.outcome).toBe("unranked");
  });

  it("recomputes outcome, gap, and quick-win status dynamically for 1-vs-1 rival focus", () => {
    const market = buildFixture();
    const allProjection = projectHeadToHeadRows(market.rows, market.columns, {
      preset: "all",
      rivalDomain: "c2.io",
      search: "",
      sortDir: "desc",
      sortKey: "volume",
    });

    expect(allProjection.counts).toEqual({
      all: 4,
      losing: 0,
      missing: 0,
      quick_wins: 0,
      winning: 2,
    });
    const againstC2 = allProjection.rows.find((row) => row.id === "kw_win_for_c2");
    expect(againstC2).toMatchObject({
      bestCompetitorDomain: "c2.io",
      bestCompetitorRank: 10,
      gap: 5,
      isQuickWin: false,
      outcome: "winning",
    });
  });

  it("keeps numeric nulls last in both ascending and descending sort", () => {
    const market = buildFixture();
    const desc = projectHeadToHeadRows(market.rows, market.columns, {
      preset: "all",
      rivalDomain: null,
      search: "",
      sortDir: "desc",
      sortKey: "volume",
    });
    const asc = projectHeadToHeadRows(market.rows, market.columns, {
      preset: "all",
      rivalDomain: null,
      search: "",
      sortDir: "asc",
      sortKey: "volume",
    });
    expect(desc.rows.at(-1)?.id).toBe("kw_win_for_c2");
    expect(asc.rows.at(-1)?.id).toBe("kw_win_for_c2");
  });

  it("parses tabs, presets, and preserves workspace navigation parameters", () => {
    expect(defaultCompetitorTab(0)).toBe("discover");
    expect(defaultCompetitorTab(2)).toBe("overview");
    expect(parseCompetitorTab("GAP")).toBe("gap");
    expect(parseCompetitorTab("invalid")).toBeNull();
    expect(parseGapPreset("quick_wins")).toBe("quick_wins");
    expect(parseGapPreset("unknown")).toBe("all");
    expect(
      competitorWorkspaceHref("prj_1", {
        outcome: "missing",
        rival: "cmp_1",
        tab: "gap",
        viewId: "",
      }),
    ).toBe("/app/prj_1/competitors?tab=gap&view=&rival=cmp_1&outcome=missing");
  });

  it("classifies rows where you rank but rival absence is unproven as unranked instead of only_you", () => {
    const columns = [
      { domain: "example.com", kind: "You" as const, label: "You" },
      { domain: "c1.io", id: "cmp_1", kind: "Managed" as const, label: "C1" },
    ];
    const market = buildCompetitorMarket(
      {
        allColumns: columns,
        competitorCount: 1,
        device: "desktop",
        engine: "google",
        key: "us::desktop::google",
        languageLabel: "English",
        location: "United States",
        locationId: "us",
        locationKind: "country",
        observations: [
          {
            checkedAt: "2026-12-10T10:00:00.000Z",
            completed: true,
            id: "kw_unproven_rival",
            keyword: "unproven rival phrase",
            quality: {
              "example.com": { evidence: "positive", freshness: "fresh", reason: null },
              "c1.io": { evidence: "unknown", freshness: "fresh", reason: "unproven_absence" },
            },
            ranked: true,
            ranks: { "example.com": 4, "c1.io": null },
            tags: [],
            volume: 400,
          },
          {
            checkedAt: "2026-12-10T10:00:00.000Z",
            completed: true,
            id: "kw_proven_only_you",
            keyword: "proven only you phrase",
            quality: {
              "example.com": { evidence: "positive", freshness: "fresh", reason: null },
              "c1.io": { evidence: "known_absent", freshness: "fresh", reason: null },
            },
            ranked: true,
            ranks: { "example.com": 3, "c1.io": null },
            tags: [],
            volume: 500,
          },
        ],
        tags: [],
        trackedKeywordCount: 2,
      },
      emptyCompetitorFilter,
    );

    expect(market.rows.find((row) => row.id === "kw_unproven_rival")?.outcome).toBe("unranked");
    expect(market.rows.find((row) => row.id === "kw_proven_only_you")?.outcome).toBe("only_you");
    expect(market.summary?.onlyYouCount).toBe(1);
  });

  it("syncs gap outcome, rival, and search query in URL while preserving view and scope params", () => {
    const base = buildGapUrlWithFilters("/app/prj_1/competitors", "?tab=gap&view=&device=desktop", {
      outcome: "quick_wins",
      q: "  rank tracker ",
      rival: "c2.io",
    });
    expect(base).toBe(
      "/app/prj_1/competitors?tab=gap&view=&device=desktop&outcome=quick_wins&rival=c2.io&q=rank+tracker",
    );
    expect(
      buildGapUrlWithFilters(
        "/app/prj_1/competitors",
        "?tab=gap&view=&outcome=quick_wins&rival=c2.io&q=rank",
        {
          outcome: "all",
          q: "",
          rival: "",
        },
      ),
    ).toBe("/app/prj_1/competitors?tab=gap&view=");
  });
});
