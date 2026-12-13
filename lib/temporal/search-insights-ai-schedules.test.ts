import { ScheduleAlreadyRunning, ScheduleOverlapPolicy } from "@temporalio/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureSearchInsightsAiSyncSchedule,
  SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
  SEARCH_INSIGHTS_AI_SYNC_WORKFLOW_TYPE,
} from "./search-insights-ai-bootstrap";

function clientMock() {
  return { create: vi.fn() };
}

describe("search insights generativeAi sync schedule bootstrap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stays in the maintenance namespace and targets searchInsightsAiSyncWorkflow", () => {
    expect(SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID.startsWith("maintenance-")).toBe(true);
    expect(SEARCH_INSIGHTS_AI_SYNC_WORKFLOW_TYPE).toBe("searchInsightsAiSyncWorkflow");
  });

  it("is gated off when scheduled maintenance is disabled", async () => {
    vi.stubEnv("SCHEDULED_MAINTENANCE_ENABLED", "0");
    const client = clientMock();

    await expect(ensureSearchInsightsAiSyncSchedule(client)).resolves.toEqual({
      scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
      status: "disabled",
    });
    expect(client.create).not.toHaveBeenCalled();
  });

  it("creates the daily AI sync schedule at 13:05 UTC", async () => {
    vi.stubEnv("SCHEDULED_MAINTENANCE_ENABLED", "1");
    const client = clientMock();

    await expect(ensureSearchInsightsAiSyncSchedule(client)).resolves.toEqual({
      scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
      status: "created",
    });
    expect(client.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: expect.objectContaining({
          args: [],
          type: "startWorkflow",
          workflowId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
          workflowType: SEARCH_INSIGHTS_AI_SYNC_WORKFLOW_TYPE,
        }),
        policies: expect.objectContaining({ overlap: ScheduleOverlapPolicy.SKIP }),
        scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
        spec: { calendars: [{ hour: 13, minute: 5 }] },
      }),
    );
  });

  it("treats an already-running schedule as existing and swallows creation errors", async () => {
    vi.stubEnv("SCHEDULED_MAINTENANCE_ENABLED", "1");
    const client = clientMock();
    client.create.mockRejectedValueOnce(
      new ScheduleAlreadyRunning("exists", SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID),
    );
    await expect(ensureSearchInsightsAiSyncSchedule(client)).resolves.toEqual({
      scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
      status: "exists",
    });

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    client.create.mockRejectedValueOnce(new Error("Temporal unavailable"));
    await expect(ensureSearchInsightsAiSyncSchedule(client)).resolves.toEqual({
      scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
      status: "failed",
    });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
