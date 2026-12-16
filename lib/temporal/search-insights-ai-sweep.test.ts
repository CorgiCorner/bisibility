import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { temporal } from "@temporalio/proto";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type {
  listSearchInsightsAiProjectIdsActivity,
  runSearchInsightsAiSyncActivity,
} from "./search-insights-ai-activities";
import { searchInsightsAiSyncWorkflowId } from "./search-insights-contract";

const workflow = "searchInsightsAiSyncWorkflow";
const legacySync = vi.fn();
let environment: TestWorkflowEnvironment;
let workflowBundle: Awaited<ReturnType<typeof bundleWorkflowCode>>;

beforeAll(async () => {
  environment = await TestWorkflowEnvironment.createLocal();
  workflowBundle = await bundleWorkflowCode({
    workflowsPath: resolve("lib/temporal/search-insights-ai-workflows.ts"),
  });
}, 180_000);

afterAll(async () => {
  await environment?.teardown();
}, 30_000);

afterEach(() => {
  expect(legacySync).not.toHaveBeenCalled();
});

function sweepWorker(
  taskQueue: string,
  listProjects: typeof listSearchInsightsAiProjectIdsActivity,
  sync: typeof runSearchInsightsAiSyncActivity,
) {
  return Worker.create({
    connection: environment.nativeConnection,
    taskQueue,
    workflowBundle,
    activities: {
      listSearchInsightsAiProjectIdsActivity: listProjects,
      runSearchInsightsAiProjectActivity: legacySync,
      runSearchInsightsAiSyncActivity: sync,
      verifySearchInsightsAiScopeActivity: async () => "current",
    },
  });
}

it("replays the recorded single-batch sweep without child commands", async () => {
  // Recorded locally before the patch with stub activities, stripped of worker and retry metadata.
  const history = readFileSync("tests/fixtures/temporal/ai-sweep-legacy-history.json", "utf8");
  await Worker.runReplayHistory(
    { workflowBundle },
    temporal.api.history.v1.History.fromObject(JSON.parse(history)),
  );
}, 120_000);

it("awaits each project child through multiple batches and a child continuation", async () => {
  const taskQueue = "ai-sweep-history";
  const projectIds = ["prj_1", "prj_2", "prj_3"];
  const range = { property: "sc-domain:example.com", start: "2026-05-18", end: "2026-09-01" };
  const sync = vi.fn<typeof runSearchInsightsAiSyncActivity>(
    async ({ projectId, searchType = "web", catchUp }) => {
      const days = typeof catchUp === "object" ? catchUp.remainingDays : 84;
      return {
        projectId,
        searchType,
        status: "synced",
        daysProcessed: 14,
        nextBatch:
          searchType === "web" && days > 14 ? { ...range, remainingDays: days - 14 } : undefined,
      };
    },
  );
  const worker = await sweepWorker(taskQueue, async () => ({ projectIds, nextCursor: null }), sync);
  const history = await worker.runUntil(async () => {
    const handle = await environment.client.workflow.start(workflow, {
      taskQueue,
      workflowId: taskQueue,
    });
    expect(await handle.result()).toEqual({ projectsFailed: 0, projectsProcessed: 3 });
    return handle.fetchHistory();
  });

  const children = history.events?.flatMap(
    ({ startChildWorkflowExecutionInitiatedEventAttributes: child }) =>
      child ? [child.workflowId] : [],
  );
  expect(children).toEqual(projectIds.map(searchInsightsAiSyncWorkflowId));
  // At most two project catch-ups run at once: the third starts after one has finished.
  const events = history.events ?? [];
  const thirdStart = events.findIndex(
    ({ startChildWorkflowExecutionInitiatedEventAttributes: child }) =>
      child?.workflowId === searchInsightsAiSyncWorkflowId("prj_3"),
  );
  const firstCompletion = events.findIndex(
    ({ childWorkflowExecutionCompletedEventAttributes }) =>
      childWorkflowExecutionCompletedEventAttributes,
  );
  expect(firstCompletion).toBeGreaterThan(-1);
  expect(thirdStart).toBeGreaterThan(firstCompletion);
  for (const id of projectIds) {
    const batches = sync.mock.calls
      .map(([input]) => input)
      .filter(({ projectId }) => projectId === id);
    expect(batches.map(({ searchType }) => searchType)).toEqual([
      ...Array(6).fill("web"),
      "webMultimodal",
      "discover",
    ]);
    expect(batches.map(({ catchUp }) => catchUp)).toEqual([
      true,
      ...[70, 56, 42, 28, 14].map((remainingDays) => ({ ...range, remainingDays })),
      true,
      true,
    ]);
  }
  await Worker.runReplayHistory({ workflowBundle }, history);
}, 120_000);

it("skips a project whose catch-up is already running without counting a failure", async () => {
  const taskQueue = "ai-sweep-duplicate";
  const client = environment.client.workflow;
  const projectId = "busy";
  // Keep the existing execution open on an unpolled queue in the test environment.
  await client.start(workflow, {
    args: [{ projectId }],
    taskQueue: "ai-active-project",
    workflowId: searchInsightsAiSyncWorkflowId(projectId),
  });
  const sync = vi.fn<typeof runSearchInsightsAiSyncActivity>().mockResolvedValue({
    projectId,
    searchType: "web",
    daysProcessed: 0,
    status: "no_new_days",
  });
  const worker = await sweepWorker(
    taskQueue,
    async () => ({ projectIds: [projectId], nextCursor: null }),
    sync,
  );
  const history = await worker.runUntil(async () => {
    const handle = await client.start(workflow, { taskQueue, workflowId: taskQueue });
    expect(await handle.result()).toEqual({ projectsFailed: 0, projectsProcessed: 1 });
    return handle.fetchHistory();
  });
  expect(history.events).toContainEqual(
    expect.objectContaining({
      startChildWorkflowExecutionFailedEventAttributes: expect.objectContaining({
        workflowId: searchInsightsAiSyncWorkflowId(projectId),
      }),
    }),
  );
  expect(sync).not.toHaveBeenCalled();
}, 120_000);

it("carries failed results, processed totals and the selected surface across pages", async () => {
  const taskQueue = "ai-sweep-pages";
  const listProjects = vi.fn(async (cursor: string | null) =>
    cursor === null
      ? { projectIds: ["failed", "paused"], nextCursor: "paused" }
      : { projectIds: ["last"], nextCursor: null },
  );
  const sync = vi.fn<typeof runSearchInsightsAiSyncActivity>(
    async ({ projectId, searchType = "web" }) => ({
      projectId,
      searchType,
      daysProcessed: 0,
      status: projectId === "failed" ? "failed" : "user_paused",
    }),
  );
  const worker = await sweepWorker(taskQueue, listProjects, sync);
  const result = await worker.runUntil(() =>
    environment.client.workflow.execute(workflow, {
      args: [{ searchType: "discover", projectsProcessed: 5, projectsFailed: 2 }],
      taskQueue,
      workflowId: taskQueue,
    }),
  );
  expect(result).toEqual({ projectsFailed: 3, projectsProcessed: 8 });
  expect(listProjects.mock.calls).toEqual([[null], ["paused"]]);
  expect(sync.mock.calls).toHaveLength(3);
  for (const projectId of ["failed", "paused", "last"]) {
    expect(sync).toHaveBeenCalledWith({ projectId, searchType: "discover", catchUp: true });
  }
}, 120_000);
