import { deferred } from "@/tests/deferred";
import { expect, it } from "vitest";
import { mocks } from "./ai-sync-test-fixture";

const { fetchAiAggregateRange } = await import("./ai-aggregate");
const { syncAiPageDayPartition } = await import("./ai-partitions");
const property = "sc-domain:example.com";
const input = {
  projectId: "prj_1",
  property,
  session: { fetchEnvelope: mocks.fetchEnvelope, property },
};
const day = "2026-05-19";

it.each(["aggregate", "page"])(
  "waits for the %s transaction lock before deleting rows",
  async (kind) => {
    const acquired = deferred<void>();
    const requested = deferred<void>();
    mocks.executeRaw.mockImplementationOnce(() => {
      requested.resolve();
      return acquired.promise;
    });
    const write =
      kind === "aggregate"
        ? fetchAiAggregateRange({ ...input, start: day, end: day })
        : syncAiPageDayPartition({ ...input, date: day });
    await Promise.race([requested.promise, write]);
    try {
      expect(mocks.executeRaw).toHaveBeenCalledOnce();
      expect(mocks.executeRaw.mock.calls[0][0].join("?")).toMatch(
        /pg_advisory_xact_lock\(hashtextextended\(\?, 0\)\)/,
      );
      expect(mocks.searchAnalyticsAiDailyDeleteMany).not.toHaveBeenCalled();
      expect(mocks.searchAnalyticsAiPageDailyDeleteMany).not.toHaveBeenCalled();
    } finally {
      acquired.resolve();
      await write;
    }
    const deletion =
      kind === "aggregate"
        ? mocks.searchAnalyticsAiDailyDeleteMany
        : mocks.searchAnalyticsAiPageDailyDeleteMany;
    expect(deletion).toHaveBeenCalledOnce();
  },
);

it("serializes overlapping aggregate ranges and identical page days within each surface", async () => {
  const range = { ...input, start: day, end: "2026-05-21" };
  const page = { ...input, date: day };
  await fetchAiAggregateRange(range);
  await fetchAiAggregateRange({
    ...range,
    start: "2026-05-20",
    end: "2026-05-22",
    searchType: "web",
  });
  await syncAiPageDayPartition(page);
  await syncAiPageDayPartition({ ...page, searchType: "web" });
  await syncAiPageDayPartition({ ...page, date: "2026-05-20" });
  await syncAiPageDayPartition({ ...page, searchType: "discover" });
  await fetchAiAggregateRange({ ...range, searchType: "discover" });
  await fetchAiAggregateRange({ ...range, projectId: "prj_2" });
  await fetchAiAggregateRange({
    ...range,
    property: "sc-domain:other.example",
    session: { ...input.session, property: "sc-domain:other.example" },
  });
  const keys = mocks.executeRaw.mock.calls.map(([, key]) => key);
  expect(keys).toHaveLength(9);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).toBe(keys[3]);
  expect(new Set(keys).size).toBe(7);
});
