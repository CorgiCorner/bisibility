import { deferred } from "@/tests/deferred";
import { beforeEach, expect, it, vi } from "vitest";
import { searchInsightsAiSyncWorkflow } from "./search-insights-ai-workflows";

const mocks = vi.hoisted(() => ({
  continueAsNew: vi.fn(),
  executeChild: vi.fn(),
  listSearchInsightsAiProjectIdsActivity: vi.fn(),
  isCancellation: vi.fn(),
  patched: vi.fn(),
  proxyActivities: vi.fn(),
  logError: vi.fn(),
  runSearchInsightsAiProjectActivity: vi.fn(),
  verifySearchInsightsAiScopeActivity: vi.fn(),
  runSearchInsightsAiSyncActivity: vi.fn(),
}));

vi.mock("@temporalio/workflow", () => ({
  continueAsNew: mocks.continueAsNew,
  executeChild: mocks.executeChild,
  ParentClosePolicy: { ABANDON: "ABANDON" },
  isCancellation: mocks.isCancellation,
  log: { error: mocks.logError },
  patched: mocks.patched,
  proxyActivities: (options: unknown) => {
    mocks.proxyActivities(options);
    return mocks;
  },
}));

const activityOptions = mocks.proxyActivities.mock.calls.map(([options]) => options);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.patched.mockReturnValue(true);
  mocks.verifySearchInsightsAiScopeActivity.mockResolvedValue("current");
});

it("limits concurrent children and continues when one child fails", async () => {
  mocks.listSearchInsightsAiProjectIdsActivity.mockResolvedValue({
    nextCursor: null,
    projectIds: ["prj_1", "prj_2", "prj_3"],
  });
  const slow = deferred<{ status: string }>();
  const failed = deferred<never>();
  const twoProjectsStarted = deferred<void>();
  const thirdProject = deferred<void>();
  mocks.executeChild
    .mockReturnValueOnce(slow.promise)
    .mockImplementationOnce(() => {
      twoProjectsStarted.resolve();
      return failed.promise;
    })
    .mockImplementationOnce(async () => {
      thirdProject.resolve();
      return { status: "synced" };
    });
  const sweep = searchInsightsAiSyncWorkflow();
  await Promise.race([twoProjectsStarted.promise, sweep]);
  expect(mocks.executeChild).toHaveBeenCalledTimes(2);
  failed.reject(new Error("child failed"));
  await Promise.race([thirdProject.promise, sweep]);
  expect(mocks.executeChild).toHaveBeenNthCalledWith(3, searchInsightsAiSyncWorkflow, {
    args: [{ projectId: "prj_3" }],
    workflowId: "search-insights-ai-sync:prj_3",
    parentClosePolicy: "ABANDON",
    workflowIdReusePolicy: "ALLOW_DUPLICATE",
  });
  slow.resolve({ status: "synced" });
  await expect(sweep).resolves.toEqual({ projectsFailed: 1, projectsProcessed: 3 });
  expect(mocks.logError).toHaveBeenCalledOnce();
});

it("replays an unpatched sweep with the single-batch activity and original cursor", async () => {
  mocks.patched.mockImplementation((id) => id !== "search-insights-ai-sweep-catch-up-v1");
  mocks.listSearchInsightsAiProjectIdsActivity.mockResolvedValue({
    nextCursor: "prj_2",
    projectIds: ["prj_2"],
  });
  await searchInsightsAiSyncWorkflow({
    cursor: "prj_1",
    projectsFailed: 1,
    projectsProcessed: 10,
    searchType: "discover",
  });
  expect(mocks.listSearchInsightsAiProjectIdsActivity).toHaveBeenCalledExactlyOnceWith("prj_1");
  expect(mocks.executeChild).not.toHaveBeenCalled();
  expect(mocks.runSearchInsightsAiProjectActivity).toHaveBeenCalledExactlyOnceWith({
    projectId: "prj_2",
    searchType: "discover",
  });
  expect(mocks.continueAsNew).toHaveBeenCalledExactlyOnceWith({
    cursor: "prj_2",
    projectsFailed: 1,
    projectsProcessed: 11,
    searchType: "discover",
  });
});

it("replays a pre-catch-up project workflow with its original activity", async () => {
  mocks.patched.mockReturnValue(false);
  const input = { projectId: "prj_1", searchType: "discover" } as const;
  const result = { ...input, daysProcessed: 0, status: "no_new_days" };
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValue(result);
  await expect(searchInsightsAiSyncWorkflow(input)).resolves.toEqual(result);
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledExactlyOnceWith(input);
  expect(mocks.listSearchInsightsAiProjectIdsActivity).not.toHaveBeenCalled();
});

it.each([true, false])("propagates sweep cancellation with patch %s", async (patched) => {
  mocks.patched.mockReturnValue(patched);
  const cancellation = new Error("cancelled");
  mocks.isCancellation.mockImplementation((error) => error === cancellation);
  mocks.listSearchInsightsAiProjectIdsActivity.mockResolvedValue({
    nextCursor: "prj_1",
    projectIds: ["prj_1"],
  });
  const sync = patched ? mocks.executeChild : mocks.runSearchInsightsAiProjectActivity;
  sync.mockRejectedValue(cancellation);
  await expect(searchInsightsAiSyncWorkflow()).rejects.toBe(cancellation);
  expect(mocks.continueAsNew).not.toHaveBeenCalled();
  expect(mocks.logError).not.toHaveBeenCalled();
});

const projectId = "prj_1";
const previous = {
  property: "sc-domain:example.com",
  start: "2026-05-20",
  end: "2026-06-21",
  remainingDays: 12,
};

function synced(daysProcessed: number, nextBatch?: typeof previous) {
  return { daysProcessed, nextBatch, projectId, status: daysProcessed ? "synced" : "no_new_days" };
}

it("catches up every surface and forwards the prior range only within its surface", async () => {
  mocks.runSearchInsightsAiSyncActivity
    .mockResolvedValueOnce(synced(14, previous))
    .mockResolvedValueOnce(synced(12))
    .mockResolvedValueOnce(synced(0))
    .mockResolvedValueOnce(synced(5));
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toEqual({
    daysProcessed: 31,
    projectId,
    status: "synced",
  });
  expect(mocks.runSearchInsightsAiSyncActivity.mock.calls.map(([input]) => input)).toEqual([
    { projectId, searchType: "web", catchUp: true },
    { projectId, searchType: "web", catchUp: previous },
    { projectId, searchType: "webMultimodal", catchUp: true },
    { projectId, searchType: "discover", catchUp: true },
  ]);
});

it.each([
  "activation_required",
  "failed",
  "needs_reauth",
  "not_connected",
  "rate_limited",
  "user_paused",
])("stops the project immediately on %s, including after partial progress", async (status) => {
  mocks.runSearchInsightsAiSyncActivity
    .mockResolvedValueOnce(synced(14, previous))
    .mockResolvedValue({ ...synced(1, previous), status });
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toEqual({
    daysProcessed: 15,
    projectId,
    status,
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(2);
});

it("preserves an explicitly requested surface and aggregate-only page budget", async () => {
  const input = { projectId, searchType: "discover", maxDaysPerRun: 0 } as const;
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(synced(0));
  await expect(searchInsightsAiSyncWorkflow(input)).resolves.toEqual({
    projectId,
    searchType: "discover",
    daysProcessed: 0,
    status: "no_new_days",
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledExactlyOnceWith({
    ...input,
    catchUp: true,
  });
});

it("bounds repeated batches that claim to store an unchanged backlog", async () => {
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValue(synced(14, previous));
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toMatchObject({
    status: "failed",
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(4);
  expect(mocks.continueAsNew).not.toHaveBeenCalled();
});

it("leaves exhausted activity retries failed without scheduling the day again", async () => {
  mocks.runSearchInsightsAiSyncActivity.mockRejectedValue(new Error("storage unavailable"));
  await expect(searchInsightsAiSyncWorkflow({ projectId })).rejects.toThrow("storage unavailable");
  expect(activityOptions).toContainEqual(
    expect.objectContaining({
      heartbeatTimeout: "2 minutes",
      retry: expect.objectContaining({ maximumAttempts: 3 }),
    }),
  );
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledExactlyOnceWith({
    projectId,
    searchType: "web",
    catchUp: true,
  });
});

it("resumes the current surface and cumulative count after five batches", async () => {
  const surface = "webMultimodal";
  const input = { projectId, searchType: surface } as const;
  for (const remainingDays of [65, 51, 37, 23, 9]) {
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(
      synced(14, { ...previous, remainingDays }),
    );
  }
  await searchInsightsAiSyncWorkflow(input);
  expect(mocks.continueAsNew).toHaveBeenCalledTimes(1);
  const [resume] = mocks.continueAsNew.mock.calls[0];
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(synced(9));
  await expect(searchInsightsAiSyncWorkflow(resume)).resolves.toEqual({
    projectId,
    searchType: surface,
    daysProcessed: 79,
    status: "synced",
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenLastCalledWith({
    ...input,
    catchUp: { ...previous, remainingDays: 9 },
  });
});

it.each([{ property: "sc-domain:example.org" }, { start: "2026-05-18" }])(
  "accepts a larger, shrinking backlog after a scope change %j",
  async (change) => {
    const input = { projectId, searchType: "web" } as const;
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(synced(14, previous));
    for (const remainingDays of [42, 28, 14]) {
      mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(
        synced(14, { ...previous, ...change, remainingDays }),
      );
    }
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(synced(14));
    await expect(searchInsightsAiSyncWorkflow(input)).resolves.toEqual({
      ...input,
      daysProcessed: 70,
      status: "synced",
    });
    expect(mocks.continueAsNew).not.toHaveBeenCalled();
  },
);

it("bounds a surface whose scope keeps changing", async () => {
  for (const [index, property] of [
    "example.com",
    "example.org",
    "example.com",
    "example.org",
  ].entries()) {
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(
      synced(1, { ...previous, property: `sc-domain:${property}`, remainingDays: 10 - index }),
    );
  }
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toMatchObject({
    status: "failed",
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(4);
});

it("keeps the stall budget across continue-as-new", async () => {
  const input = { projectId, searchType: "web" } as const;
  for (const remainingDays of [50, 40, 30, 30, 30]) {
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(
      synced(10, { ...previous, remainingDays }),
    );
  }
  await searchInsightsAiSyncWorkflow(input);
  const [resume] = mocks.continueAsNew.mock.calls[0];
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(
    synced(10, { ...previous, remainingDays: 30 }),
  );
  await expect(searchInsightsAiSyncWorkflow(resume)).resolves.toMatchObject({
    daysProcessed: 60,
    status: "failed",
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(6);
});
