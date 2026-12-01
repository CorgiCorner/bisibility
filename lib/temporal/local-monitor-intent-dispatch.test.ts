import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, expect, it, vi } from "vitest";
import { dispatchLocalMonitorIntents } from "./local-monitor-intent-dispatch";

const f = vi.hoisted(() => ({
  query: vi.fn(),
  write: vi.fn(),
  access: vi.fn(),
  request: vi.fn(),
  load: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $queryRaw: f.query, $transaction: f.transaction },
}));
vi.mock("@/lib/operations/access-extension", () => ({
  assertRequestAccess: f.request,
  assertRequestAccessInTransaction: f.access,
}));
vi.mock("@/lib/local-monitor-worker/repository", () => ({
  loadMonitorJob: f.load,
  MONITOR_WORKER_LEASE_MS: 300_000,
}));
vi.mock("./scheduler-client", () => ({
  getSchedulerTemporalClient: vi.fn(),
}));

const activation = () => new OperationAccessDeniedError({ reason: "activation_required" });
beforeEach(() => {
  vi.resetAllMocks();
  f.transaction.mockImplementation(async (run: (tx: unknown) => unknown) =>
    run({ $queryRaw: f.query, $executeRaw: f.write }),
  );
});

it("blocks a new submit without request access before workflow start while dispatching paid and retained collection", async () => {
  const jobs = [
    { id: "new-free", projectId: "free", runId: null },
    { id: "new-paid", projectId: "paid", runId: null },
    { id: "retained", projectId: "free", runId: "original-run" },
  ];
  f.query.mockResolvedValueOnce(jobs);
  f.load.mockImplementation(async (_tx, id) => ({
    ...jobs.find((job) => job.id === id),
    state: "queued",
    leaseExpiresAt: null,
    expiresAt: new Date(Date.now() + 3600000),
  }));
  f.request.mockImplementation(async (id) => {
    if (id === "free") throw activation();
  });
  f.access.mockImplementation(async (_tx, id) => {
    if (id === "free") throw activation();
  });
  const start = vi.fn();
  await expect(dispatchLocalMonitorIntents({ start })).resolves.toEqual({ started: 2 });
  expect(start.mock.calls).toEqual([["new-paid"], ["retained"]]);
  expect(f.write).toHaveBeenCalledTimes(1);
  const [sql, ...values] = f.write.mock.calls[0];
  // The refused intent waits under a lease instead of a terminal block, so it leaves the
  // dispatch window and restarts once the account is paid.
  expect(sql.join("?")).not.toContain("state='blocked'");
  expect(sql.join("?")).toContain('"leaseExpiresAt"=');
  expect(values).toContain("new-free");
  expect(values).toContain("activation_required");
});

it("blocks a refused intent whose consent has already expired", async () => {
  f.query.mockResolvedValueOnce([{ id: "stale-free", projectId: "free" }]);
  f.load.mockResolvedValue({
    id: "stale-free",
    projectId: "free",
    runId: null,
    state: "queued",
    leaseExpiresAt: null,
    expiresAt: new Date(Date.now() - 1000),
  });
  f.request.mockRejectedValue(activation());
  f.access.mockRejectedValue(activation());
  const start = vi.fn();
  await expect(dispatchLocalMonitorIntents({ start })).resolves.toEqual({ started: 0 });
  expect(start).not.toHaveBeenCalled();
  expect(f.write.mock.calls[0][0].join("?")).toContain("state='blocked'");
});

it("starts an account that passes the request check as before, without a locking transaction", async () => {
  f.query.mockResolvedValueOnce([{ id: "paid", projectId: "paid" }]);
  const start = vi.fn();
  await expect(dispatchLocalMonitorIntents({ start })).resolves.toEqual({ started: 1 });
  expect(f.request).toHaveBeenCalledExactlyOnceWith("paid");
  expect(f.transaction).not.toHaveBeenCalled();
  expect(f.load).not.toHaveBeenCalled();
  expect(start.mock.calls).toEqual([["paid"]]);
});

it("isolates a row whose dispatch check fails and keeps dispatching the rest", async () => {
  const jobs = [
    { id: "broken", projectId: "free", runId: null },
    { id: "billing-error", projectId: "paid-b", runId: null },
    { id: "healthy", projectId: "paid-c", runId: null },
  ];
  f.query.mockResolvedValueOnce(jobs);
  f.request.mockImplementation(async (id) => {
    if (id === "free") throw activation();
    if (id === "paid-b") throw new Error("billing resolution failed");
  });
  f.load.mockRejectedValue(new Error("stored command no longer matches its hash"));
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const start = vi.fn();
  await expect(dispatchLocalMonitorIntents({ start })).resolves.toEqual({ started: 3 });
  // A failed check falls back to the pre-gate behavior: the workflow claim re-runs the
  // same check and fails only that row's workflow.
  expect(start.mock.calls).toEqual([["broken"], ["billing-error"], ["healthy"]]);
  expect(f.write).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledTimes(2);
  error.mockRestore();
});

it("still surfaces an unavailable workflow service", async () => {
  f.query.mockResolvedValueOnce([{ id: "paid", projectId: "paid" }]);
  const start = vi.fn().mockRejectedValue(new Error("connection refused"));
  await expect(dispatchLocalMonitorIntents({ start })).rejects.toThrow("connection refused");
});
