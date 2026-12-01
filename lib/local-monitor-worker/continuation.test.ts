import { beforeEach, describe, expect, it, vi } from "vitest";
import { continueMonitorRun } from "./continuation";

const f = vi.hoisted(() => ({
  load: vi.fn(),
  assert: vi.fn(),
  transition: vi.fn(),
  scope: vi.fn(),
  item: vi.fn(),
  read: vi.fn(),
  progress: vi.fn(),
  write: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./repository", () => ({
  loadMonitorJob: f.load,
  assertMonitorClaim: f.assert,
  transitionMonitorJob: f.transition,
}));
vi.mock("./continuation-item", () => ({ continueMonitorItem: f.item }));
vi.mock("./progress", () => ({ monitorProgress: f.progress }));
vi.mock("@/lib/local-monitoring-store/access", () => ({ localProjectScope: f.scope }));
vi.mock("@/lib/local-monitoring-host/read", () => ({ readLocalHostRun: f.read }));

const claim = { id: "job", token: "token", generation: 1 };
const job = {
  id: "job",
  actorId: "actor",
  runId: "run",
  reason: null as string | null,
  pollIntervalMs: 60000,
  collectionDeadline: new Date("2999-01-01"),
  command: { projectId: "public-project", targetIds: ["lmt_abcdefghijklmnopqrstuvwx"] },
};
const db = {
  $transaction: async (run: (tx: unknown) => unknown) =>
    run({
      $executeRaw: f.write,
      localMeasurementRun: {
        findFirstOrThrow: async () => ({ publicId: "lmr_abcdefghijklmnopqrstuvwx" }),
      },
    }),
};
const clock = () => new Date("2026-11-17T12:00:00.000Z");
function retained(reason: string | null) {
  f.load.mockResolvedValue({ ...job, reason });
  f.assert.mockResolvedValue({ ...job, reason });
}
beforeEach(() => {
  vi.resetAllMocks();
  f.scope.mockResolvedValue({ project: { id: "project" } });
  f.item.mockResolvedValue("complete");
  f.read.mockResolvedValue({ items: [] });
});

describe("retained run after a mid-run activation refusal", () => {
  it("ends a run whose unsent work was refused as blocked with the activation reason", async () => {
    retained("activation_required");
    f.progress.mockReturnValue("complete");
    await expect(continueMonitorRun(claim, db as never, clock)).resolves.toEqual({
      state: "blocked",
      nextPollMs: null,
    });
    expect(f.transition).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      claim,
      "blocked",
      "activation_required",
      clock(),
    );
  });
  it("keeps polling the refused run while its sent work is still collecting", async () => {
    retained("activation_required");
    f.progress.mockReturnValue("pending");
    await expect(continueMonitorRun(claim, db as never, clock)).resolves.toEqual({
      state: "pending",
      nextPollMs: 60000,
    });
    expect(f.transition).not.toHaveBeenCalled();
    expect(f.write).toHaveBeenCalledTimes(1);
  });
  it("completes an unrefused run exactly as before", async () => {
    retained(null);
    f.progress.mockReturnValue("complete");
    await continueMonitorRun(claim, db as never, clock);
    expect(f.transition).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      claim,
      "complete",
      null,
      clock(),
    );
  });
});
