import { prisma } from "@/lib/db/prisma";
import { describe, expect, it, vi } from "vitest";
import {
  buildPositionHistorySeries,
  getRankTrackerListPositionHistory,
  qualifyPositionHistoryChecks,
  type RawPositionHistoryRow,
} from "./rank-tracker-position-history";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: vi.fn() } }));

function makeRawRow(overrides: Partial<RawPositionHistoryRow> = {}): RawPositionHistoryRow {
  const checkedAt = overrides.checkedAt ?? new Date("2026-12-13T10:00:00.000Z");
  const targetRevision = "rev_target_1";
  const scope = { location: "United States", language: "en", device: "desktop" };
  return {
    id: "rc_1",
    keywordId: "kw_internal_1",
    keywordPublicId: "kw_1",
    position: 2,
    checkedAt,
    createdAt: checkedAt,
    normalizationVersion: "v1",
    requestedDepth: 100,
    status: "completed",
    provider: "dataforseo",
    headTargetRevisionId: targetRevision,
    obsProjectId: "project_1",
    obsCompleteness: "complete",
    obsConfiguredScope: scope,
    obsEffectiveScope: scope,
    obsRequestPolicy: {
      evidence: {
        version: 1,
        targetRevision,
        policyRevision: "pol_1",
        identityRevision: "id_1",
        observedAt: checkedAt.toISOString(),
        requestedAt: checkedAt.toISOString(),
        completeThrough: { organic_result: 100 },
      },
    },
    obsProvider: "dataforseo",
    obsSurface: "web_serp",
    obsEngine: "google",
    obsCreatedAt: checkedAt,
    ...overrides,
  };
}

describe("buildPositionHistorySeries", () => {
  it("carries forward pre-window positions and updates buckets on check days", () => {
    const asOf = new Date("2026-12-14T20:00:00.000Z");
    const series = buildPositionHistorySeries(
      [
        { keywordId: "kw_1", position: 8, checkedAt: new Date("2026-12-10T10:00:00Z") },
        { keywordId: "kw_1", position: 2, checkedAt: new Date("2026-12-13T10:00:00Z") },
        { keywordId: "kw_2", position: 15, checkedAt: new Date("2026-12-12T10:00:00Z") },
        { keywordId: "kw_2", position: null, checkedAt: new Date("2026-12-14T10:00:00Z") },
        { keywordId: "kw_3", position: 42, checkedAt: new Date("2026-12-14T08:00:00Z") },
        { keywordId: "kw_4", position: 65, checkedAt: new Date("2026-12-14T09:00:00Z") },
      ],
      { asOf, days: 4 },
    );

    expect(series).toEqual([
      { date: "2026-12-11", top3: 0, top4_10: 1, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-12", top3: 0, top4_10: 1, top11_20: 1, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-13", top3: 1, top4_10: 0, top11_20: 1, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-14", top3: 1, top4_10: 0, top11_20: 0, top21_50: 1, pos51Plus: 1 },
    ]);
  });

  it("returns zeroed day slots when checks are empty", () => {
    const asOf = new Date("2026-12-14T10:00:00.000Z");
    const series = buildPositionHistorySeries([], { asOf, days: 2 });
    expect(series).toEqual([
      { date: "2026-12-13", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-14", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
    ]);
  });

  it("clamps pos51Plus to positions 51..100 and breaks same-timestamp ties deterministically by id", () => {
    const asOf = new Date("2026-12-14T12:00:00.000Z");
    const sameTime = new Date("2026-12-14T09:00:00.000Z");
    const series = buildPositionHistorySeries(
      [
        { id: "rc_2", keywordId: "kw_1", position: 15, checkedAt: sameTime },
        { id: "rc_1", keywordId: "kw_1", position: 2, checkedAt: sameTime },
        { id: "rc_3", keywordId: "kw_2", position: 100, checkedAt: sameTime },
        { id: "rc_4", keywordId: "kw_3", position: 101, checkedAt: sameTime },
      ],
      { asOf, days: 1 },
    );
    expect(series).toEqual([
      { date: "2026-12-14", top3: 0, top4_10: 0, top11_20: 1, top21_50: 0, pos51Plus: 1 },
    ]);
  });

  it("skips local and ai_overview views and logs DB failures cleanly", async () => {
    const queryRaw = vi.mocked(prisma.$queryRaw);
    queryRaw.mockClear();

    await expect(
      getRankTrackerListPositionHistory("project_1", {
        mode: "flat-server",
        selectedKeywordIds: ["kw_1"],
        query: { reportScope: { view: "local" } },
      }),
    ).resolves.toEqual([]);
    await expect(
      getRankTrackerListPositionHistory("project_1", {
        mode: "flat-server",
        selectedKeywordIds: ["kw_1"],
        query: { reportScope: { view: "ai_overviews" } },
      }),
    ).resolves.toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    queryRaw.mockRejectedValueOnce(new Error("db down"));
    await expect(
      getRankTrackerListPositionHistory("project_1", {
        mode: "flat-server",
        selectedKeywordIds: ["kw_1"],
        query: { reportScope: { view: "general" } },
      }),
    ).resolves.toEqual([]);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("scopes history SQL with recording cutoff, checkedAt bounds, comparisonAllowed, and left-joined observation runs", async () => {
    const queryRaw = vi.mocked(prisma.$queryRaw);
    queryRaw.mockReset();
    queryRaw.mockResolvedValueOnce([]);

    await getRankTrackerListPositionHistory("project_1", {
      mode: "flat-server",
      selectedKeywordIds: ["kw_1"],
      query: { reportScope: { view: "general" } },
    });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const firstArg = queryRaw.mock.calls[0]?.[0] as unknown;
    const sqlStrings = Array.isArray(firstArg) ? firstArg.join(" ") : String(firstArg ?? "");
    expect(sqlStrings).toContain('LEFT JOIN "observation_runs" ob');
    expect(sqlStrings).toContain('ob."createdAt" <=');
    expect(sqlStrings).toContain('rc."createdAt" <=');
    expect(sqlStrings).toContain('rc."checkedAt" >=');
    expect(sqlStrings).toContain('rc."checkedAt" <=');
    expect(sqlStrings).toContain('rc."comparisonAllowed"');
  });

  it("rejects missing observation, missing targetRevision, missing/future observedAt, scope_mismatch, and unproven_absence", () => {
    const asOf = new Date("2026-12-14T20:00:00.000Z");
    const valid = makeRawRow({ id: "rc_valid", position: 7 });
    const noObs = makeRawRow({ id: "rc_no_obs", obsCompleteness: null });
    const noTargetRev = makeRawRow({
      id: "rc_no_rev",
      obsRequestPolicy: {
        evidence: {
          version: 1,
          observedAt: "2026-12-13T10:00:00.000Z",
          completeThrough: { organic_result: 100 },
        },
      },
    });
    const noObservedAt = makeRawRow({
      id: "rc_no_obs_at",
      obsRequestPolicy: {
        evidence: {
          version: 1,
          targetRevision: "rev_target_1",
          completeThrough: { organic_result: 100 },
        },
      },
    });
    const futureObservedAt = makeRawRow({
      id: "rc_future",
      obsRequestPolicy: {
        evidence: {
          version: 1,
          targetRevision: "rev_target_1",
          observedAt: "2026-12-15T00:00:00.000Z",
          completeThrough: { organic_result: 100 },
        },
      },
    });
    const scopeMismatch = makeRawRow({
      id: "rc_mismatch",
      obsConfiguredScope: { location: "United States", language: "en", device: "desktop" },
      obsEffectiveScope: { location: "Canada", language: "en", device: "desktop" },
    });
    const unprovenAbsence = makeRawRow({
      id: "rc_unproven",
      position: null,
      requestedDepth: 100,
      checkedAt: new Date("2026-12-14T10:00:00.000Z"),
      obsRequestPolicy: {
        evidence: {
          version: 1,
          targetRevision: "rev_target_1",
          observedAt: "2026-12-14T10:00:00.000Z",
          completeThrough: { organic_result: 10 },
        },
      },
    });

    const accepted = qualifyPositionHistoryChecks(
      [valid, noObs, noTargetRev, noObservedAt, futureObservedAt, scopeMismatch, unprovenAbsence],
      { projectId: "project_1", asOf },
    );
    expect(accepted.map((c) => c.id)).toEqual(["rc_valid"]);
  });

  it("keeps only rows matching the active comparisonKey and aggregates positive + known_absent history", async () => {
    const asOf = new Date("2026-12-14T20:00:00.000Z");
    const day1 = new Date("2026-12-12T10:00:00.000Z");
    const day2 = new Date("2026-12-13T10:00:00.000Z");
    const day3 = new Date("2026-12-14T10:00:00.000Z");

    const rows: RawPositionHistoryRow[] = [
      // Incompatible earlier revision & provider -> excluded against latest rev_target_1
      makeRawRow({
        id: "rc_old_rev",
        position: 1,
        checkedAt: day1,
        obsRequestPolicy: {
          evidence: {
            version: 1,
            targetRevision: "rev_old",
            policyRevision: "pol_1",
            identityRevision: "id_1",
            observedAt: day1.toISOString(),
            completeThrough: { organic_result: 100 },
          },
        },
      }),
      makeRawRow({
        id: "rc_old_provider",
        position: 2,
        checkedAt: day1,
        obsProvider: "serper",
      }),
      makeRawRow({
        id: "rc_pos_day2",
        position: 3,
        checkedAt: day2,
      }),
      // Known absent on day3 clears Top 3 bucket
      makeRawRow({
        id: "rc_absent_day3",
        position: null,
        checkedAt: day3,
      }),
      // Unobserved / incomplete check for kw_2 -> excluded completely
      makeRawRow({
        id: "rc_kw2_bad",
        keywordId: "kw_internal_2",
        keywordPublicId: "kw_2",
        position: 1,
        checkedAt: day2,
        obsCompleteness: null,
      }),
    ];

    const queryRaw = vi.mocked(prisma.$queryRaw);
    queryRaw.mockReset();
    queryRaw.mockResolvedValueOnce(rows);

    const series = await getRankTrackerListPositionHistory("project_1", {
      mode: "flat-server",
      selectedKeywordIds: ["kw_1", "kw_2"],
      query: { reportScope: { asOf: asOf.toISOString(), view: "general" } },
    });

    expect(series.slice(-3)).toEqual([
      { date: "2026-12-12", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-13", top3: 1, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-14", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
    ]);
  });

  it("stops at intervening incompatible measurements (A-B-A) and non-comparable checks", async () => {
    const asOf = new Date("2026-12-14T20:00:00.000Z");
    const day12 = new Date("2026-12-12T10:00:00.000Z");
    const day13 = new Date("2026-12-13T10:00:00.000Z");
    const day14 = new Date("2026-12-14T10:00:00.000Z");

    const abaSeries = buildPositionHistorySeries(
      qualifyPositionHistoryChecks(
        [
          makeRawRow({ id: "rc_12", position: 2, checkedAt: day12, obsProvider: "dataforseo" }),
          makeRawRow({
            id: "rc_13",
            position: 15,
            checkedAt: day13,
            provider: "serper",
            obsProvider: "serper",
          }),
          makeRawRow({ id: "rc_14", position: 7, checkedAt: day14, obsProvider: "dataforseo" }),
        ],
        { projectId: "project_1", asOf },
      ),
      { asOf, days: 3 },
    );
    expect(abaSeries).toEqual([
      { date: "2026-12-12", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-13", top3: 0, top4_10: 0, top11_20: 0, top21_50: 0, pos51Plus: 0 },
      { date: "2026-12-14", top3: 0, top4_10: 1, top11_20: 0, top21_50: 0, pos51Plus: 0 },
    ]);

    const blockedMid = qualifyPositionHistoryChecks(
      [
        makeRawRow({ id: "rc_a1", position: 2, checkedAt: day12 }),
        makeRawRow({
          id: "rc_disallowed",
          position: 5,
          checkedAt: day13,
          comparisonAllowed: false,
        }),
        makeRawRow({ id: "rc_a2", position: 8, checkedAt: day14 }),
      ],
      { projectId: "project_1", asOf },
    );
    expect(blockedMid.map((c) => c.id)).toEqual(["rc_a2"]);
  });

  it("enforces observation and check recording cutoffs without creating future boundaries", () => {
    const asOf = new Date("2026-12-14T20:00:00.000Z");
    const day12 = new Date("2026-12-12T10:00:00.000Z");
    const day13 = new Date("2026-12-13T10:00:00.000Z");
    const afterAsOf = new Date("2026-12-14T20:01:00.000Z");

    const accepted = qualifyPositionHistoryChecks(
      [
        makeRawRow({ id: "rc_valid_12", position: 4, checkedAt: day12 }),
        makeRawRow({ id: "rc_late_obs", position: 2, checkedAt: day13, obsCreatedAt: afterAsOf }),
        makeRawRow({ id: "rc_late_check", position: 1, checkedAt: day13, createdAt: afterAsOf }),
      ],
      { projectId: "project_1", asOf },
    );
    expect(accepted.map((c) => c.id)).toEqual(["rc_valid_12"]);
  });
});
