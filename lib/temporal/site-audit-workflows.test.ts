import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  batch: vi.fn(),
  fail: vi.fn(),
  notify: vi.fn(async () => undefined),
  next: vi.fn(),
  sleep: vi.fn(),
}));
vi.mock("@temporalio/workflow", () => ({
  proxyActivities: () => ({
    crawlSiteAuditBatchActivity: mocks.batch,
    failSiteAuditActivity: mocks.fail,
    notifySiteAuditCompletionActivity: mocks.notify,
  }),
  continueAsNew: mocks.next,
  isCancellation: () => false,
  sleep: mocks.sleep,
}));

import { siteAuditCrawlWorkflow } from "./site-audit-workflows";

beforeEach(() => {
  vi.clearAllMocks();
});
describe("site audit workflow", () => {
  it("continues as new after twenty active batches", async () => {
    mocks.batch.mockResolvedValue({ state: "running", pagesCrawled: 1, stopReason: null });
    mocks.next.mockResolvedValue("continued");
    await expect(siteAuditCrawlWorkflow({ runId: "run" })).resolves.toBe("continued");
    expect(mocks.batch).toHaveBeenCalledTimes(20);
    expect(mocks.next).toHaveBeenCalledWith({ runId: "run", batches: 0 });
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it.each(["complete", "stopped", "failed", "cancelled", "paused"])(
    "stops when the run is %s and notifies only on non-cancelled crawls",
    async (state) => {
      mocks.batch.mockResolvedValue({ state, pagesCrawled: 4, stopReason: null });
      await expect(siteAuditCrawlWorkflow({ runId: "run" })).resolves.toMatchObject({ state });
      expect(mocks.next).not.toHaveBeenCalled();
      if (state === "cancelled") {
        expect(mocks.notify).not.toHaveBeenCalled();
      } else {
        expect(mocks.notify).toHaveBeenCalledWith({ runId: "run" });
      }
    },
  );
  it("skips completion notification for recheck runs and ignores notify failures", async () => {
    mocks.batch.mockResolvedValue({ state: "complete", pagesCrawled: 2, stopReason: "finished" });
    await siteAuditCrawlWorkflow({ runId: "run", findingRecheck: true });
    expect(mocks.notify).not.toHaveBeenCalled();

    mocks.notify.mockRejectedValueOnce(new Error("mail unavailable"));
    await expect(siteAuditCrawlWorkflow({ runId: "run" })).resolves.toMatchObject({
      state: "complete",
    });
  });
  it("marks an exhausted activity failed so the user can resume it", async () => {
    mocks.batch.mockRejectedValue(new Error("activity exhausted"));
    mocks.fail.mockResolvedValue({ state: "failed", pagesCrawled: 4, stopReason: "error" });
    await expect(siteAuditCrawlWorkflow({ runId: "run", generation: 2 })).resolves.toMatchObject({
      state: "failed",
    });
    expect(mocks.fail).toHaveBeenCalledWith({ runId: "run", generation: 2 });
  });
});
