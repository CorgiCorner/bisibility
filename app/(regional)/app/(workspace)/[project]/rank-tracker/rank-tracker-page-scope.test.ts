import { localFixtureAsOf, localFixtureSelection } from "@/lib/dashboard-local/test-fixtures";
import { defaultRankTrackerQueryState } from "@/lib/keywords/rank-tracker-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadRankTrackerPageList } from "./rank-tracker-page-data";

const mocks = vi.hoisted(() => ({
  flat: vi.fn(),
  grouped: vi.fn(),
  local: vi.fn(),
  options: vi.fn(),
}));
vi.mock("@/lib/queries/rank-tracker-list", () => ({ getRankTrackerKeywordList: mocks.flat }));
vi.mock("@/lib/queries/rank-tracker-grouped-list", () => ({
  getRankTrackerGroupedList: mocks.grouped,
}));
vi.mock("@/lib/queries/rank-tracker-local-list", () => ({ loadRankTrackerLocalList: mocks.local }));
vi.mock("@/lib/queries/rank-tracker-personal-context", () => ({
  loadRankTrackerPersonalContext: vi.fn(),
}));
vi.mock("@/lib/queries/rank-tracker-session-report", () => ({
  createSessionRankTrackerReportOptions: mocks.options,
}));
const project = "prj_abcdefghijklmnopqrstuvwx",
  scope = {
    view: "general" as const,
    subject: null,
    comparisonDays: 28 as const,
    asOf: localFixtureAsOf.toISOString(),
  };
function query() {
  return { ...structuredClone(defaultRankTrackerQueryState), page: 3, reportScope: scope };
}
describe("actual Rank Tracker automatic grouping and scope dispatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.setSystemTime(localFixtureAsOf);
    mocks.options.mockResolvedValue({ asOf: localFixtureAsOf });
    mocks.flat.mockImplementation(async ({ query }) => ({ rows: [], resolvedLens: query.lens }));
    mocks.grouped.mockImplementation(async ({ query }) => ({
      groups: [],
      resolvedLens: query.lens,
    }));
    mocks.local.mockResolvedValue({ mode: "flat-server" });
  });
  it.each([0, 1, 2])("dispatches the real automatic grouping with %i markets", async (count) => {
    const result = await loadRankTrackerPageList(project, query(), count);
    const grouped = count > 1,
      selected = grouped ? mocks.grouped : mocks.flat;
    expect(result.mode).toBe(grouped ? "grouped-server" : "flat-server");
    expect(result.query.reportScope).toEqual(scope);
    expect(selected).toHaveBeenCalledWith(
      {
        projectRef: project,
        query: expect.objectContaining({ grouped, reportScope: scope, page: 3 }),
      },
      expect.objectContaining({ asOf: localFixtureAsOf }),
    );
    expect(mocks.options).toHaveBeenCalledWith(localFixtureAsOf, 28);
    expect(mocks.local).not.toHaveBeenCalled();
  });
  it("uses a flat table when the URL or saved view selects one market", async () => {
    const requested = {
      ...query(),
      grouped: true,
      lens: { device: "all" as const, locationId: "US" },
    };
    const result = await loadRankTrackerPageList(project, requested, 3, { explicitGrouping: true });

    expect(result.mode).toBe("flat-server");
    expect(result.query).toMatchObject({ grouped: false, lens: requested.lens });
    expect(mocks.grouped).not.toHaveBeenCalled();
  });
  it("preserves an explicit grouping choice without markets", async () => {
    const result = await loadRankTrackerPageList(project, { ...query(), grouped: true }, 0, {
      explicitGrouping: true,
    });
    expect(result.mode).toBe("grouped-server");
    expect(mocks.grouped).toHaveBeenCalledOnce();
  });
  it.each([0, 2])(
    "Local follows the same automatic grouping with %i markets and never requests the General list",
    async (count) => {
      const requested = {
        ...query(),
        reportScope: { ...scope, view: "local" as const, subject: localFixtureSelection },
      };
      await loadRankTrackerPageList(project, requested, count);
      expect(mocks.local).toHaveBeenCalledWith(
        project,
        expect.objectContaining({
          grouped: count > 1,
          reportScope: requested.reportScope,
        }),
        expect.objectContaining({ asOf: localFixtureAsOf }),
      );
      expect(mocks.flat).not.toHaveBeenCalled();
      expect(mocks.grouped).not.toHaveBeenCalled();
    },
  );
});
