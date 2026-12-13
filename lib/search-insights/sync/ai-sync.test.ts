import { describe, expect, it, vi } from "vitest";
import { mocks } from "./ai-sync-test-fixture";

const { fetchAiAggregateRange } = await import("./ai-aggregate");
const { syncAiPageDayPartition } = await import("./ai-partitions");
const { runAiSearchSyncForProject } = await import("./ai-sync");

describe("search insights generativeAi sync", () => {
  it("clamps aggregate start to 2026-05-18 and deletes the full fetched range even on empty rows", async () => {
    const before = await fetchAiAggregateRange({
      end: "2026-05-17",
      projectId: "prj_1",
      property: "sc-domain:example.com",
      session: { fetchEnvelope: mocks.fetchEnvelope, property: "sc-domain:example.com" },
      start: "2026-05-01",
    });
    expect(before).toEqual({ kind: "before_history", returnedDays: 0 });
    expect(mocks.fetchEnvelope).not.toHaveBeenCalled();

    const emptyResult = await fetchAiAggregateRange({
      end: "2026-05-20",
      projectId: "prj_1",
      property: "sc-domain:example.com",
      session: { fetchEnvelope: mocks.fetchEnvelope, property: "sc-domain:example.com" },
      start: "2026-05-01",
    });
    expect(emptyResult).toEqual({ kind: "no_data", returnedDays: 0 });
    expect(mocks.fetchEnvelope).toHaveBeenCalledWith(
      expect.objectContaining({
        dimensions: ["date"],
        endDate: "2026-05-20",
        scope: "generativeAi",
        startDate: "2026-05-18",
        type: "web",
      }),
    );
    expect(mocks.searchAnalyticsAiDailyDeleteMany).toHaveBeenCalledWith({
      where: {
        date: {
          gte: new Date("2026-05-18T00:00:00.000Z"),
          lte: new Date("2026-05-20T00:00:00.000Z"),
        },
        projectId: "prj_1",
        property: "sc-domain:example.com",
        searchType: "web",
      },
    });
    expect(mocks.requestUsageCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ source: "gsc_ai" }),
    });
  });

  it("skips page partition sync before 2026-05-18 and tags stored partitions with source gsc_ai", async () => {
    const skipped = await syncAiPageDayPartition({
      date: "2026-05-17",
      projectId: "prj_1",
      property: "sc-domain:example.com",
      session: { fetchEnvelope: mocks.fetchEnvelope, property: "sc-domain:example.com" },
    });
    expect(skipped.storedRows).toBe(0);

    mocks.fetchEnvelope.mockResolvedValueOnce({
      rows: [
        { clicks: 4, ctr: 0.05, impressions: 80, keys: ["https://example.com/a"] },
        { clicks: 0, ctr: 0, impressions: 10, keys: [""] },
      ],
    });
    const stored = await syncAiPageDayPartition({
      date: "2026-05-19",
      projectId: "prj_1",
      property: "sc-domain:example.com",
      session: { fetchEnvelope: mocks.fetchEnvelope, property: "sc-domain:example.com" },
    });
    expect(stored.storedRows).toBe(1);
    expect(mocks.syncPartitionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ dimensions: "page", source: "gsc_ai" }),
      }),
    );
  });

  it("syncs newest missing page partitions up to maxDaysPerRun and respects existing partitions", async () => {
    mocks.gscImportFindUnique.mockResolvedValue({
      earliestTargetDate: new Date("2026-05-10T00:00:00Z"),
      newestFinalizedDate: new Date("2026-05-20T00:00:00Z"),
      pausedReason: null,
    });
    mocks.syncPartitionFindMany.mockResolvedValue([
      {
        date: new Date("2026-05-19T00:00:00Z"),
        fetchedAt: new Date("2026-05-20T13:00:00Z"),
      },
    ]);

    const result = await runAiSearchSyncForProject({
      maxDaysPerRun: 2,
      now: new Date("2026-05-22T00:00:00Z"),
      projectId: "prj_1",
    });

    expect(result).toEqual({
      daysProcessed: 2,
      projectId: "prj_1",
      searchType: "web",
      status: "synced",
    });
    const pageDates = mocks.fetchEnvelope.mock.calls
      .filter(([arg]) => arg.dimensions?.[0] === "page")
      .map(([arg]) => arg.startDate);
    expect(pageDates).toEqual(["2026-05-20", "2026-05-18"]);
    mocks.fetchEnvelope.mockClear();
    await runAiSearchSyncForProject({
      maxDaysPerRun: 3,
      now: new Date("2026-05-22T13:00:00Z"),
      projectId: "prj_1",
    });
    expect(
      mocks.fetchEnvelope.mock.calls
        .filter(([arg]) => arg.dimensions?.[0] === "page")
        .map(([arg]) => arg.startDate),
    ).toEqual(["2026-05-19", "2026-05-20", "2026-05-18"]);
  });

  it.each([true, false])(
    "prioritizes only due unsettled days over a long backlog (%s)",
    async (due) => {
      mocks.probeFreshness.mockResolvedValue({ newestFinalizedDate: "2026-06-20" });
      mocks.syncPartitionFindMany.mockResolvedValue([
        {
          date: new Date("2026-06-19T00:00:00Z"),
          fetchedAt: new Date(due ? "2026-06-21T13:00:00Z" : "2026-06-22T13:00:00Z"),
        },
      ]);
      await runAiSearchSyncForProject({
        now: new Date("2026-06-22T13:00:00Z"),
        projectId: "prj_1",
      });
      const dates = mocks.fetchEnvelope.mock.calls
        .filter(([arg]) => arg.dimensions?.[0] === "page")
        .map(([arg]) => arg.startDate);
      expect(dates).toHaveLength(14);
      expect(dates.slice(0, 2)).toEqual(
        due ? ["2026-06-19", "2026-06-20"] : ["2026-06-20", "2026-06-18"],
      );
      if (!due) expect(dates).not.toContain("2026-06-19");
    },
  );

  it("replaces an empty page day fetched before settlement once the provider fills it", async () => {
    const firstRun = new Date("2026-05-22T13:00:00Z");
    const laterRun = new Date("2026-05-23T13:00:00Z");
    const date = new Date("2026-05-20T00:00:00Z");
    const input = { maxDaysPerRun: 1, projectId: "prj_1" };
    mocks.gscImportFindUnique.mockResolvedValue({ earliestTargetDate: date, pausedReason: null });

    vi.setSystemTime(firstRun);
    try {
      await runAiSearchSyncForProject({ ...input, now: firstRun });
      expect(mocks.searchAnalyticsAiPageDailyCreateMany).not.toHaveBeenCalled();
      const partition = mocks.syncPartitionUpsert.mock.calls[0][0].create;
      expect(partition).toMatchObject({ date, fetchedAt: firstRun, returnedRows: 0 });
      mocks.syncPartitionFindMany.mockResolvedValue([partition]);
      await runAiSearchSyncForProject({ ...input, now: firstRun });
      expect(mocks.syncPartitionUpsert).toHaveBeenCalledTimes(1);

      vi.setSystemTime(laterRun);
      mocks.fetchEnvelope.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
        rows: [{ clicks: 4, ctr: 0.05, impressions: 80, keys: ["https://example.com/a"] }],
      });
      const result = await runAiSearchSyncForProject({ ...input, now: laterRun });
      expect(result).toMatchObject({ daysProcessed: 1, status: "synced" });
      expect(mocks.searchAnalyticsAiPageDailyDeleteMany).toHaveBeenCalledTimes(2);
      expect(mocks.searchAnalyticsAiPageDailyCreateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: [expect.objectContaining({ clicks: 4, date })] }),
      );

      mocks.syncPartitionFindMany.mockResolvedValue([{ date, fetchedAt: laterRun }]);
      const settled = await runAiSearchSyncForProject({
        ...input,
        now: new Date("2026-05-24T13:00:00Z"),
      });
      expect(settled).toMatchObject({ daysProcessed: 0, status: "no_new_days" });
      expect(mocks.syncPartitionUpsert).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

const projectId = "prj_1";
const property = "sc-domain:example.com";
const now = new Date("2026-05-23T13:00:00Z");
const range = { property, start: "2026-05-18", end: "2026-05-20", remainingDays: 2 };

it("reports the remaining missing days and accounts each page batch with one aggregate and evaluation", async () => {
  const input = { catchUp: true, maxDaysPerRun: 1, now, projectId } as const;
  const first = await runAiSearchSyncForProject(input);
  expect(first.nextBatch).toEqual(range);
  expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
  mocks.syncPartitionFindMany.mockResolvedValue([
    { date: new Date("2026-05-20"), fetchedAt: now },
    { date: new Date("2026-05-19"), fetchedAt: now },
  ]);
  const last = await runAiSearchSyncForProject({ ...input, catchUp: range });
  expect(last.nextBatch).toBeUndefined();
  expect(last.scope).toEqual({ end: range.end, property, start: range.start });
  expect(mocks.evaluateAlerts).toHaveBeenCalledTimes(1);
  expect(mocks.probeFreshness).toHaveBeenCalledTimes(1);
  expect(
    mocks.requestUsageCreate.mock.calls.map(([{ data }]) => [data.source, data.operation]),
  ).toEqual([
    ["gsc_ai", "aggregate"],
    ["gsc_ai", "dimensional"],
    ["gsc_ai", "dimensional"],
  ]);
});

it.each([
  ["2026-05-23T13:00Z", 1],
  ["2026-05-22T13:00Z", 0],
])("counts only unsettled days due on %s", async (clock, remainingDays) => {
  mocks.syncPartitionFindMany.mockResolvedValue([
    { date: new Date("2026-05-18"), fetchedAt: now },
    { date: new Date("2026-05-19"), fetchedAt: new Date("2026-05-20T13:00Z") },
    { date: new Date("2026-05-20"), fetchedAt: new Date("2026-05-21T13:00Z") },
  ]);
  const result = await runAiSearchSyncForProject({
    catchUp: true,
    maxDaysPerRun: 1,
    now: new Date(clock),
    projectId,
  });
  expect(result.nextBatch?.remainingDays ?? 0).toBe(remainingDays);
  expect(result.daysProcessed).toBe(1);
});

it("rechecks aggregate and freshness after a property changes between batches", async () => {
  const result = await runAiSearchSyncForProject({
    catchUp: { ...range, property: "sc-domain:example.org" },
    maxDaysPerRun: 1,
    now,
    projectId,
  });
  expect(result.nextBatch).toEqual(range);
  expect(mocks.probeFreshness).toHaveBeenCalledTimes(1);
  expect(mocks.searchAnalyticsAiDailyDeleteMany).toHaveBeenCalledTimes(1);
});

it("refreshes aggregates for an expanded import range between batches", async () => {
  const result = await runAiSearchSyncForProject({
    catchUp: { ...range, start: "2026-05-19" },
    maxDaysPerRun: 1,
    now,
    projectId,
  });
  expect(result.nextBatch).toEqual(range);
  expect(mocks.searchAnalyticsAiDailyDeleteMany).toHaveBeenCalledTimes(1);
});

it("returns no continuation for fully settled or aggregate-only work", async () => {
  const input = { catchUp: true, now, projectId } as const;
  const aggregateOnly = await runAiSearchSyncForProject({ ...input, maxDaysPerRun: 0 });
  expect(aggregateOnly.nextBatch).toBeUndefined();
  expect(aggregateOnly.daysProcessed).toBe(0);
  mocks.syncPartitionFindMany.mockResolvedValue(
    ["2026-05-18", "2026-05-19", "2026-05-20"].map((day) => ({
      date: new Date(day),
      fetchedAt: now,
    })),
  );
  const settled = await runAiSearchSyncForProject(input);
  expect(settled.nextBatch).toBeUndefined();
  expect(settled.status).toBe("no_new_days");
  expect(mocks.evaluateAlerts).toHaveBeenCalledTimes(2);
});
