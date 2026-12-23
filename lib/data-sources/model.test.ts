import { describe, expect, it } from "vitest";
import {
  DAILY_SYNC_STALE_MS,
  DAY_MS,
  type DataSourceFacts,
  dataSourceStatus,
  HOUR_MS,
  rankingsStaleAfter,
} from "./model";

const now = new Date("2026-12-22T12:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const facts = (overrides: Partial<DataSourceFacts> = {}): DataSourceFacts => ({
  blockedByPlan: false,
  connection: "connected",
  failed: false,
  lastSuccessAt: ago(HOUR_MS),
  nextAt: new Date(now.getTime() + HOUR_MS),
  refreshing: false,
  staleAfterMs: DAILY_SYNC_STALE_MS,
  ...overrides,
});
const status = (overrides: Partial<DataSourceFacts>) =>
  dataSourceStatus("search_console", facts(overrides), now);

describe("data source state", () => {
  it.each([
    ["ok", {}],
    ["ok", { lastSuccessAt: ago(DAILY_SYNC_STALE_MS) }],
    ["stale", { lastSuccessAt: ago(DAILY_SYNC_STALE_MS + 1) }],
    ["ok", { lastSuccessAt: ago(400 * DAY_MS), staleAfterMs: null }],
    ["never", { lastSuccessAt: null }],
    ["failed", { failed: true }],
    ["failed", { failed: true, lastSuccessAt: null }],
    ["blocked_by_plan", { blockedByPlan: true, failed: true }],
    ["needs_reauth", { blockedByPlan: true, connection: "needs_reauth" as const }],
    ["not_connected", { blockedByPlan: true, connection: "not_connected" as const }],
  ])("is %s for %o", (state, overrides) => {
    expect(status(overrides).state).toBe(state);
  });

  it.each([
    { blockedByPlan: true },
    { connection: "needs_reauth" as const },
    { connection: "not_connected" as const },
  ])("never promises a next update or progress it cannot make: %o", (blocker) => {
    expect(status({ ...blocker, refreshing: true })).toMatchObject({
      nextAt: null,
      refreshing: false,
    });
  });

  it("keeps the last success visible when the plan blocks new data", () => {
    expect(status({ blockedByPlan: true }).lastSuccessAt).toEqual(ago(HOUR_MS));
  });

  it("offers a free refresh only for the sources the refresh operation accepts", () => {
    const kinds = (["rankings", "search_console", "analytics", "site_audit"] as const).map(
      (id) => dataSourceStatus(id, facts(), now).refresh,
    );
    expect(kinds).toEqual(["paid", "free", "free", "none"]);
  });
});

it("uses the shortest keyword cadence for rankings and ignores unscheduled keywords", () => {
  expect(rankingsStaleAfter(["monthly", "daily", "manual"])).toBe(2 * DAY_MS);
  expect(rankingsStaleAfter(["manual", "paused", "custom_cron"])).toBeNull();
});
