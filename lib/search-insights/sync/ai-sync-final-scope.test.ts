import { beforeEach, expect, it, vi } from "vitest";
import { mocks } from "./ai-sync-test-fixture";

const relay = vi.hoisted(() => ({
  continueAsNew: vi.fn(),
  runSearchInsightsAiSyncActivity: vi.fn(),
  verifySearchInsightsAiScopeActivity: vi.fn(),
}));
vi.mock("@temporalio/workflow", () => ({
  continueAsNew: relay.continueAsNew,
  patched: () => true,
  proxyActivities: () => relay,
}));

const activities = await import("@/lib/temporal/search-insights-ai-activities");
const { searchInsightsAiSyncWorkflow } = await import(
  "@/lib/temporal/search-insights-ai-workflows"
);
const projectId = "prj_1";
const original = "sc-domain:example.com";
const replacement = "sc-domain:example.org";

beforeEach(() => {
  relay.runSearchInsightsAiSyncActivity.mockImplementation(
    activities.runSearchInsightsAiSyncActivity,
  );
  relay.verifySearchInsightsAiScopeActivity.mockImplementation((input) =>
    activities.verifySearchInsightsAiScopeActivity(input),
  );
  relay.continueAsNew.mockImplementation(searchInsightsAiSyncWorkflow);
});

it.each(["reconnect", "extend history", "unchanged"])(
  "revalidates the scope after provider I/O of the final page batch (%s)",
  async (change) => {
    let property = original;
    let earliest = "2026-05-20";
    mocks.resolveConnection.mockImplementation(async () => ({
      connectionId: "conn_1",
      credentials: { login: property },
      property,
    }));
    mocks.gscImportFindUnique.mockImplementation(async () => ({
      earliestTargetDate: new Date(earliest),
      pausedReason: null,
    }));
    mocks.createSession.mockImplementation(async ({ login }) => ({
      property: login,
      fetchEnvelope: async (query: { dimensions: string[]; type: string }) => {
        if (login === original && query.type === "discover" && query.dimensions[0] === "page") {
          if (change === "reconnect") property = replacement;
          if (change === "extend history") earliest = "2026-05-19";
        }
        return { rows: [] };
      },
    }));
    mocks.syncPartitionFindMany.mockImplementation(async ({ where }) =>
      mocks.syncPartitionUpsert.mock.calls
        .map(([{ create }]) => create)
        .filter((p) => p.searchType === where.searchType && p.property === where.property),
    );

    const changed = change !== "unchanged";
    const result = await searchInsightsAiSyncWorkflow({ projectId });
    expect(result).toEqual({ daysProcessed: changed ? 6 : 3, projectId, status: "synced" });
    expect(relay.verifySearchInsightsAiScopeActivity).toHaveBeenCalledTimes(changed ? 2 : 1);
    expect(mocks.createSession).toHaveBeenCalledTimes(changed ? 6 : 3);
    expect(relay.verifySearchInsightsAiScopeActivity.mock.invocationCallOrder[0]).toBeGreaterThan(
      mocks.syncPartitionUpsert.mock.invocationCallOrder[2],
    );
    const stored = mocks.syncPartitionUpsert.mock.calls.map(([{ create: p }]) => [
      p.property,
      p.searchType,
      p.date.toISOString().slice(0, 10),
    ]);
    const surfaces = ["web", "webMultimodal", "discover"];
    expect(stored).toEqual([
      ...surfaces.map((s) => [original, s, "2026-05-20"]),
      ...(changed ? surfaces.map((s) => [property, s, earliest]) : []),
    ]);
  },
);

it.each(["activation_required", "not_connected", "user_paused", "rate_limited", "needs_reauth"])(
  "applies the %s gate before verifying the scope",
  async (status) => {
    if (status === "activation_required")
      mocks.activationRefusalOf.mockResolvedValueOnce({ reason: status });
    if (status === "not_connected") mocks.resolveConnection.mockResolvedValueOnce(null);
    if (status === "user_paused") mocks.isProjectSyncPaused.mockResolvedValueOnce(true);
    if (status === "needs_reauth" || status === "rate_limited") {
      mocks.gscImportFindUnique.mockResolvedValueOnce({ pausedReason: status });
    }
    const verified = await activities.verifySearchInsightsAiScopeActivity({
      projectId,
      scope: { property: replacement, end: "2026-05-20", start: "2026-05-18" },
    });
    expect(verified).toBe(status);
    expect(mocks.createSession).not.toHaveBeenCalled();
    if (status === "activation_required") expect(mocks.resolveConnection).not.toHaveBeenCalled();
  },
);
