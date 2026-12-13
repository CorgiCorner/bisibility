import { WorkflowExecutionAlreadyStartedError } from "@temporalio/common";
import { beforeEach, expect, it, vi } from "vitest";
import {
  searchInsightsBackfillWorkflow,
  searchInsightsSyncWorkflow,
} from "./search-insights-workflows";

const mocks = vi.hoisted(() => ({
  backfill: vi.fn(),
  isCancellation: vi.fn(),
  incremental: vi.fn(),
  patched: vi.fn(),
  startAi: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("@temporalio/workflow", () => ({
  isCancellation: mocks.isCancellation,
  ParentClosePolicy: { ABANDON: "ABANDON" },
  log: { warn: mocks.warn },
  startChild: mocks.startAi,
  patched: mocks.patched,
  proxyActivities: () => ({
    deliverSearchInsightsMilestoneActivity: vi.fn(),
    runSearchInsightsBackfillBatchActivity: mocks.backfill,
    runSearchInsightsIncrementalActivity: mocks.incremental,
  }),
}));

const project = { projectId: "project_1" };
const sync = () => searchInsightsSyncWorkflow(project);
const backfill = () =>
  searchInsightsBackfillWorkflow({ ...project, property: "sc-domain:example.com" });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.patched.mockReturnValue(true);
  mocks.incremental.mockResolvedValue({ ...project, daysProcessed: 0, status: "no_new_days" });
  mocks.backfill
    .mockResolvedValueOnce({ daysProcessed: 7, done: false, importId: "imp_1" })
    .mockResolvedValueOnce({ daysProcessed: 0, done: true, importId: null });
});

it.each([
  {
    trigger: "incremental",
    run: sync,
    result: { ...project, daysProcessed: 0, status: "no_new_days" },
    starts: 1,
  },
  { trigger: "backfill", run: backfill, result: { days: 7, status: "completed" }, starts: 2 },
])(
  "preserves the $trigger result if scheduling AI Search fails",
  async ({ run, result, starts }) => {
    mocks.startAi.mockRejectedValue(new Error("Temporal start unavailable"));
    await expect(run()).resolves.toEqual(result);
    expect(mocks.startAi).toHaveBeenCalledTimes(starts);
    expect(mocks.warn).toHaveBeenCalledTimes(starts);
  },
);

it("omits child starts when replay lacks the patch marker", async () => {
  mocks.patched.mockImplementation((patch) => patch === "search-import-first-data-milestone-v1");
  await sync();
  await backfill();
  expect(mocks.startAi).not.toHaveBeenCalled();
});

it("treats an existing AI workflow as a successful handoff", async () => {
  mocks.startAi.mockRejectedValueOnce(
    new WorkflowExecutionAlreadyStartedError(
      "Active",
      "search-insights-ai-sync:project_1",
      "searchInsightsAiSyncWorkflow",
    ),
  );
  await expect(sync()).resolves.toMatchObject({ status: "no_new_days" });
  expect(mocks.startAi).toHaveBeenCalledOnce();
  expect(mocks.warn).not.toHaveBeenCalled();
});

it("lets parent cancellation during the start propagate", async () => {
  const cancellation = new Error("parent cancelled");
  mocks.startAi.mockRejectedValueOnce(cancellation);
  mocks.isCancellation.mockImplementation((error) => error === cancellation);
  await expect(sync()).rejects.toBe(cancellation);
});

it("returns while the AI workflow is still executing", async () => {
  const result = vi.fn();
  mocks.startAi.mockResolvedValueOnce({ result });
  await expect(sync()).resolves.toMatchObject({ status: "no_new_days" });
  expect(mocks.startAi).toHaveBeenCalledOnce();
  expect(result).not.toHaveBeenCalled();
});

it("skips planning retries and starts on the first durable day", async () => {
  mocks.backfill
    .mockReset()
    .mockResolvedValueOnce({ daysProcessed: 0, importId: "imp_1" })
    .mockResolvedValueOnce({ daysProcessed: 2, importId: "imp_1" })
    .mockResolvedValueOnce({ blocked: true, daysProcessed: 0 });
  await searchInsightsBackfillWorkflow({
    ...project,
    property: "sc-domain:example.com",
    source: "gsc",
  });
  expect(mocks.startAi).toHaveBeenCalledOnce();
  expect(mocks.startAi.mock.invocationCallOrder[0]).toBeGreaterThan(
    mocks.backfill.mock.invocationCallOrder[1],
  );
});

it("preserves an incremental activity failure before the AI start", async () => {
  const failure = new Error("incremental failed");
  mocks.incremental.mockRejectedValueOnce(failure);
  await expect(sync()).rejects.toBe(failure);
  expect(mocks.startAi).not.toHaveBeenCalled();
});
