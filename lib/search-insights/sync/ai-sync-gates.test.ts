import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderRateLimitedError } from "@/lib/providers/rate-limit";
import { describe, expect, it, vi } from "vitest";
import { mocks } from "./ai-sync-test-fixture";

const { runAiSearchSyncForProject, runAiSearchSyncForProjectSurfaces } = await import("./ai-sync");

describe("AI Search sync gates", () => {
  it.each(["needs_reauth", "rate_limited"])("honors the main import %s pause", async (reason) => {
    mocks.gscImportFindUnique.mockResolvedValue({ pausedReason: reason });
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      status: reason,
    });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("isolates alert failures after finalized page partitions have committed", async () => {
    mocks.probeFreshness.mockResolvedValue({ newestFinalizedDate: "2026-06-20" });
    mocks.registryFindFirst.mockRejectedValueOnce(new Error("alert database unavailable"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(
        runAiSearchSyncForProject({
          analyticsTrigger: "scheduled",
          maxDaysPerRun: 1,
          now: new Date("2026-06-23T18:00Z"),
          projectId: "prj_1",
          searchType: "discover",
        }),
      ).resolves.toMatchObject({ daysProcessed: 1, status: "synced", searchType: "discover" });
      expect(mocks.syncPartitionUpsert.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.registryFindFirst.mock.invocationCallOrder[0],
      );
      expect(logged).toHaveBeenCalledOnce();
    } finally {
      logged.mockRestore();
    }
  });

  it("can sync AI while the Performance import has a generic error", async () => {
    mocks.gscImportFindUnique.mockResolvedValue({ pausedReason: "error" });
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      status: "synced",
    });
  });

  it("probes once for all surfaces and accounts the probe to AI Search", async () => {
    await runAiSearchSyncForProjectSurfaces({
      maxDaysPerRun: 0,
      now: new Date("2026-05-22T13:00:00Z"),
      projectId: "prj_1",
    });
    expect(mocks.createSession).toHaveBeenCalledOnce();
    expect(mocks.probeFreshness).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ source: "gsc_ai" }),
    );
    expect(mocks.fetchEnvelope.mock.calls.map(([arg]) => arg.type)).toEqual([
      "web",
      "webMultimodal",
      "discover",
    ]);
  });

  it("propagates unexpected scheduled errors to the per-project activity retry", async () => {
    const failure = new Error("storage offline");
    mocks.fetchEnvelope
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(new Error("second failure"));
    await expect(
      runAiSearchSyncForProjectSurfaces({
        analyticsTrigger: "scheduled",
        maxDaysPerRun: 0,
        projectId: "prj_1",
      }),
    ).rejects.toBe(failure);
    expect(mocks.probeFreshness).toHaveBeenCalledOnce();
    expect(mocks.fetchEnvelope.mock.calls.map(([arg]) => arg.type)).toEqual([
      "web",
      "webMultimodal",
      "discover",
    ]);
  });

  it("honors a quota pause that lands during an AI import", async () => {
    mocks.gscImportFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ pausedReason: "rate_limited" });
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      daysProcessed: 1,
      status: "rate_limited",
    });
    expect(mocks.fetchEnvelope).toHaveBeenCalledTimes(2);
    expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
  });

  it("does not evaluate when the user pauses between page days", async () => {
    mocks.isProjectSyncPaused
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      daysProcessed: 1,
      status: "user_paused",
    });
    expect(mocks.syncPartitionUpsert).toHaveBeenCalledOnce();
    expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
  });

  it.each([
    ["rate_limited", new ProviderRateLimitedError("gsc")],
    ["failed", new Error("page-day request failed")],
  ] as const)(
    "does not evaluate when the page-day request exits as %s",
    async (status, failure) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        mocks.fetchEnvelope.mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(failure);
        await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
          daysProcessed: 0,
          status,
        });
        expect(mocks.fetchEnvelope).toHaveBeenCalledTimes(2);
        expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
      } finally {
        logged.mockRestore();
      }
    },
  );

  it("evaluates already settled data when there are no page days left to process", async () => {
    const date = new Date("2026-05-20T00:00:00Z");
    const now = new Date("2026-05-24T13:00:00Z");
    mocks.gscImportFindUnique.mockResolvedValue({ earliestTargetDate: date, pausedReason: null });
    mocks.syncPartitionFindMany.mockResolvedValue([{ date, fetchedAt: now }]);

    await expect(runAiSearchSyncForProject({ now, projectId: "prj_1" })).resolves.toMatchObject({
      daysProcessed: 0,
      status: "no_new_days",
    });
    expect(mocks.syncPartitionUpsert).not.toHaveBeenCalled();
    expect(mocks.evaluateAlerts).toHaveBeenCalledExactlyOnceWith({
      end: "2026-05-20",
      projectId: "prj_1",
      property: "sc-domain:example.com",
      searchType: "web",
    });
  });

  it("respects user pause and routes auth errors to provider gsc without touching gsc_ai", async () => {
    mocks.isProjectSyncPaused.mockResolvedValueOnce(true);
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      status: "user_paused",
    });

    mocks.fetchEnvelope.mockRejectedValueOnce(new ProviderRateLimitedError("gsc"));
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      status: "rate_limited",
    });

    mocks.fetchEnvelope.mockRejectedValueOnce(new ProviderAuthError("gsc", "expired"));
    await expect(runAiSearchSyncForProject({ projectId: "prj_1" })).resolves.toMatchObject({
      status: "needs_reauth",
    });
    expect(mocks.markProviderNeedsReauth).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "gsc" }),
    );
  });
});

it("rechecks activation before accessing the provider on a continuation", async () => {
  mocks.activationRefusalOf.mockResolvedValueOnce({ reason: "activation_required" });
  const result = await runAiSearchSyncForProject({
    catchUp: {
      start: "2026-05-18",
      end: "2026-06-03",
      property: "sc-domain:example.com",
      remainingDays: 4,
    },
    projectId: "prj_1",
  });
  expect(result.status).toBe("activation_required");
  expect(mocks.assertRequestAccess).toHaveBeenCalledExactlyOnceWith("prj_1", {
    dataSource: "gsc",
  });
  expect(mocks.createSession).not.toHaveBeenCalled();
});

it("reports the completed catch-up scope even before AI history starts", async () => {
  const projectId = "prj_1";
  mocks.probeFreshness.mockResolvedValue({ newestFinalizedDate: "2026-05-01" });
  const done = await runAiSearchSyncForProject({ projectId, catchUp: true });
  expect(done).toMatchObject({
    status: "no_new_days",
    scope: {
      start: "2026-05-18",
      end: "2026-05-01",
      property: "sc-domain:example.com",
    },
  });
  expect(done.nextBatch).toBeUndefined();
  const single = await runAiSearchSyncForProject({ projectId });
  expect(single).not.toHaveProperty("scope");
  expect(mocks.fetchEnvelope).not.toHaveBeenCalled();
  expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
});
