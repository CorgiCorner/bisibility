import { beforeEach, expect, it, vi } from "vitest";
import { searchInsightsAiSyncWorkflow } from "./search-insights-ai-workflows";

const mocks = vi.hoisted(() => ({
  runSearchInsightsAiSyncActivity: vi.fn(),
  continueAsNew: vi.fn(),
  verifySearchInsightsAiScopeActivity: vi.fn(),
}));

vi.mock("@temporalio/workflow", () => ({
  continueAsNew: mocks.continueAsNew,
  patched: () => true,
  proxyActivities: () => mocks,
}));

const projectId = "prj_1";
const original = { property: "sc-domain:example.com", start: "2026-06-01", end: "2026-06-20" };
const replacement = { ...original, property: "sc-domain:example.org" };

function batch(scope: typeof original, remainingDays = 0) {
  return {
    projectId,
    daysProcessed: 1,
    status: "synced",
    scope,
    ...(remainingDays > 0 && { nextBatch: { ...scope, remainingDays } }),
  };
}

function visited() {
  return mocks.runSearchInsightsAiSyncActivity.mock.calls.map(([{ searchType }]) => searchType);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.verifySearchInsightsAiScopeActivity.mockResolvedValue("current");
});

it.each([replacement, { ...original, start: "2026-05-18" }])(
  "revisits earlier surfaces if the last surface completes under a new scope %j",
  async (changed) => {
    for (const scope of [original, original, changed, changed, changed]) {
      mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(batch(scope));
    }
    await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toEqual({
      projectId,
      daysProcessed: 5,
      status: "synced",
    });
    expect(visited()).toEqual(["web", "webMultimodal", "discover", "web", "webMultimodal"]);
    expect(mocks.continueAsNew).not.toHaveBeenCalled();
  },
);

it("carries the remaining surfaces and property across continue-as-new after a mid-surface reconnect", async () => {
  const sync = mocks.runSearchInsightsAiSyncActivity;
  for (const result of [
    batch(original),
    batch(original, 8),
    batch(replacement, 40),
    batch(replacement, 26),
    batch(replacement, 12),
  ])
    sync.mockResolvedValueOnce(result);
  await searchInsightsAiSyncWorkflow({ projectId });
  expect(mocks.continueAsNew).toHaveBeenCalledTimes(1);
  const [resume] = mocks.continueAsNew.mock.calls[0];
  sync.mockResolvedValue(batch(replacement));
  await expect(searchInsightsAiSyncWorkflow(resume)).resolves.toMatchObject({
    daysProcessed: 8,
    status: "synced",
  });
  expect(visited()).toEqual([
    "web",
    "webMultimodal",
    "webMultimodal",
    "webMultimodal",
    "webMultimodal",
    "webMultimodal",
    "web",
    "discover",
  ]);
  expect(sync.mock.calls[5][0].catchUp).toEqual({ ...replacement, remainingDays: 12 });
});

it("bounds reconnects across surface boundaries and workflow continuations", async () => {
  for (const scope of [original, replacement, replacement, original, original, replacement]) {
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(batch(scope));
  }
  await searchInsightsAiSyncWorkflow({ projectId });
  expect(mocks.continueAsNew).toHaveBeenCalledTimes(1);
  const [resume] = mocks.continueAsNew.mock.calls[0];
  await expect(searchInsightsAiSyncWorkflow(resume)).resolves.toMatchObject({
    status: "failed",
    daysProcessed: 6,
  });
  expect(visited()).toEqual(["web", "webMultimodal", "web", "discover", "web", "webMultimodal"]);
});

it("keeps completed surfaces when the target window shrinks or a later surface probes a newer cutoff", async () => {
  for (const scope of [
    original,
    { ...original, start: "2026-06-04" },
    { ...original, start: "2026-06-04", end: "2026-06-21" },
  ]) {
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(batch(scope));
  }
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toMatchObject({
    status: "synced",
    daysProcessed: 3,
  });
  expect(visited()).toEqual(["web", "webMultimodal", "discover"]);
});

it("starts a fresh stall budget for the replacement property", async () => {
  const input = { projectId, searchType: "web" } as const;
  for (const result of [
    batch(original, 8),
    batch(original, 8),
    batch(original, 8),
    batch(replacement, 40),
    batch(replacement, 40),
    batch(replacement, 40),
    batch(replacement),
  ])
    mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(result);
  await searchInsightsAiSyncWorkflow(input);
  const [resume] = mocks.continueAsNew.mock.calls[0];
  await expect(searchInsightsAiSyncWorkflow(resume)).resolves.toMatchObject({
    status: "synced",
    daysProcessed: 7,
    searchType: "web",
  });
  expect(visited()).toEqual(Array(7).fill("web"));
});

it("bounds scope changes detected only after the final surface across continue-as-new", async () => {
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValue(batch(original));
  mocks.verifySearchInsightsAiScopeActivity.mockResolvedValue("changed");
  mocks.continueAsNew.mockImplementation(searchInsightsAiSyncWorkflow);
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toMatchObject({
    status: "failed",
    daysProcessed: 9,
  });
  expect(mocks.verifySearchInsightsAiScopeActivity).toHaveBeenCalledTimes(3);
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(9);
});

it("returns newly observed stop statuses from final verification", async () => {
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValue(batch(original));
  mocks.verifySearchInsightsAiScopeActivity.mockResolvedValue("rate_limited");
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toMatchObject({
    status: "rate_limited",
    daysProcessed: 3,
  });
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(3);
});

it("counts each post-write scope change only once", async () => {
  for (const scope of [original, replacement, original]) {
    for (let i = 0; i < 3; i++)
      mocks.runSearchInsightsAiSyncActivity.mockResolvedValueOnce(batch(scope));
  }
  mocks.verifySearchInsightsAiScopeActivity
    .mockResolvedValueOnce("changed")
    .mockResolvedValueOnce("changed")
    .mockResolvedValueOnce("current");
  mocks.continueAsNew.mockImplementation(searchInsightsAiSyncWorkflow);
  await expect(searchInsightsAiSyncWorkflow({ projectId })).resolves.toEqual({
    projectId,
    status: "synced",
    daysProcessed: 9,
  });
  expect(mocks.verifySearchInsightsAiScopeActivity).toHaveBeenCalledTimes(3);
});

it("propagates exhausted verification retries without repeating the provider activities", async () => {
  mocks.runSearchInsightsAiSyncActivity.mockResolvedValue(batch(original));
  mocks.verifySearchInsightsAiScopeActivity.mockRejectedValue(new Error("failed read"));
  await expect(searchInsightsAiSyncWorkflow({ projectId })).rejects.toThrow("failed read");
  expect(mocks.runSearchInsightsAiSyncActivity).toHaveBeenCalledTimes(3);
});
