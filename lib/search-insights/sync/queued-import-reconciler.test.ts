import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reconcileQueuedSearchInsightsImports } from "./queued-import-reconciler";

const requestAccess = vi.hoisted(() => ({
  assertOperationAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertOperationAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
  assertRequestAccess: vi.fn(async (_projectId: string): Promise<void> => {}),
  assertRequestAccessInTransaction: vi.fn(
    async (_tx: unknown, _projectId: string): Promise<void> => {},
  ),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  ...requestAccess,
  withRequestAccessScope: <T>(run: () => Promise<T>) => run(),
}));
beforeEach(() => {
  for (const check of Object.values(requestAccess)) check.mockReset();
});

const mocks = vi.hoisted(() => ({
  findHeld: vi.fn(),
  findMany: vi.fn(),
  resolveGa4: vi.fn(),
  resolveGsc: vi.fn(),
  start: vi.fn(),
  startSync: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    projectSyncPause: { findUnique: async () => null },
    searchAnalyticsImport: {
      // The hold recheck page and the main scan are separate queries; route them apart so each
      // test controls the one it is about.
      findMany: (args: { where: { lastErrorClass?: unknown } }) =>
        args.where.lastErrorClass === "activation_required"
          ? mocks.findHeld(args)
          : mocks.findMany(args),
      updateMany: mocks.updateMany,
    },
  },
}));
vi.mock("@/lib/temporal/search-insights-client", () => ({
  startSearchInsightsBackfillWorkflow: mocks.start,
  startSearchInsightsSyncWorkflow: mocks.startSync,
}));
vi.mock("./credentials", () => ({ resolveSearchInsightsConnection: mocks.resolveGsc }));
vi.mock("./sessions-credentials", () => ({ resolveOrganicSessionsConnection: mocks.resolveGa4 }));

const queued = (overrides = {}) => ({
  cursorDate: new Date("2026-07-01"),
  earliestTargetDate: new Date("2025-03-01"),
  id: "import_1",
  pausedReason: null,
  projectId: "project_1",
  property: "sc-domain:example.com",
  source: "gsc",
  state: "queued",
  workflowId: null,
  ...overrides,
});

describe("reconcileQueuedSearchInsightsImports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
    mocks.findHeld.mockResolvedValue([]);
    mocks.resolveGsc.mockResolvedValue({ property: "sc-domain:example.com" });
    mocks.resolveGa4.mockResolvedValue({ property: "123456789" });
    mocks.start.mockResolvedValue({ workflowId: "workflow_1" });
    mocks.startSync.mockResolvedValue({ workflowId: "sync_workflow_1" });
    mocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it("skips a queued import without request access and starts the next eligible project", async () => {
    const access = requestAccess.assertRequestAccess.mockRejectedValueOnce(
      new OperationAccessDeniedError({ reason: "activation_required" }),
    );
    mocks.findMany.mockResolvedValue([
      queued({ projectId: "free_project" }),
      queued({ id: "import_2", projectId: "paid_project" }),
    ]);
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toMatchObject({
      skippedReasons: { activation_required: 1 },
      skipped: 1,
      attempted: 1,
      failed: 0,
    });
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ projectId: "paid_project" }),
    );
    expect(mocks.startSync).toHaveBeenCalledTimes(0);
    access.mockRestore();
  });

  it("holds rows refused for request access so a later paid import is not starved by the scan limit", async () => {
    type Row = ReturnType<typeof queued> & { lastErrorClass: string | null; updatedAt: number };
    let clock = 0;
    const table: Row[] = [
      ...Array.from({ length: 100 }, (_, index) =>
        Object.assign(queued({ id: `free_${index}`, projectId: `free_project_${index}` }), {
          lastErrorClass: null,
          updatedAt: clock++,
        }),
      ),
      Object.assign(queued({ id: "paid_import", projectId: "paid_project" }), {
        lastErrorClass: null,
        updatedAt: clock++,
      }),
    ];
    const held = (row: Row) => row.lastErrorClass === "activation_required";
    const query = ({
      cursor,
      take,
      where,
    }: {
      cursor?: { id: string };
      take: number;
      where: { lastErrorClass?: unknown };
    }) => {
      const wantsHeld = where.lastErrorClass === "activation_required";
      const rows = table
        .filter((row) => (wantsHeld ? held(row) : !held(row)) && row.state === "queued")
        .sort((a, b) => (wantsHeld ? a.updatedAt - b.updatedAt : 0));
      const start = cursor ? rows.findIndex((row) => row.id === cursor.id) + 1 : 0;
      return Promise.resolve(rows.slice(start, start + take));
    };
    mocks.findMany.mockImplementation(query);
    mocks.findHeld.mockImplementation(query);
    mocks.updateMany.mockImplementation(({ data, where }) => {
      const row = table.find((candidate) => candidate.id === where.id);
      if (!row || (where.lastErrorClass && row.lastErrorClass !== where.lastErrorClass)) {
        return Promise.resolve({ count: 0 });
      }
      if ("lastErrorClass" in data) {
        row.lastErrorClass = data.lastErrorClass;
        row.updatedAt = clock++;
      }
      return Promise.resolve({ count: 1 });
    });
    const access = requestAccess.assertRequestAccess.mockImplementation(async (projectId) => {
      if (projectId.startsWith("free_")) {
        throw new OperationAccessDeniedError({ reason: "activation_required" });
      }
    });

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toMatchObject({
      attempted: 0,
      scanned: 100,
      skippedReasons: { activation_required: 100 },
    });
    expect(table.filter(held)).toHaveLength(100);
    expect(mocks.start).not.toHaveBeenCalled();

    const second = await reconcileQueuedSearchInsightsImports();
    expect(second).toMatchObject({ attempted: 1, failed: 0, stamped: 1 });
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ projectId: "paid_project" }),
    );
    // The bounded recheck page rotates instead of reading the same held rows every sweep.
    const firstRecheck = access.mock.calls.slice(100, 125).map(([projectId]) => projectId);
    expect(firstRecheck).toEqual(Array.from({ length: 25 }, (_, index) => `free_project_${index}`));
    access.mockClear();
    await reconcileQueuedSearchInsightsImports();
    expect(access.mock.calls.slice(0, 25).map(([projectId]) => projectId)).toEqual(
      Array.from({ length: 25 }, (_, index) => `free_project_${index + 25}`),
    );
    access.mockRestore();
  });

  it("releases a held row once its account may run requests and starts it in that sweep", async () => {
    const row = { ...queued({ id: "held_import" }), lastErrorClass: "activation_required" };
    let released = false;
    mocks.findHeld.mockImplementation(() => Promise.resolve(released ? [] : [row]));
    mocks.findMany.mockImplementation(() => Promise.resolve(released ? [row] : []));
    mocks.updateMany.mockImplementation(({ data }) => {
      if (data.lastErrorClass === null) released = true;
      return Promise.resolve({ count: 1 });
    });
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toMatchObject({
      attempted: 1,
      released: 1,
      stamped: 1,
    });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      data: { lastErrorClass: null },
      where: { id: "held_import", lastErrorClass: "activation_required" },
    });
    expect(mocks.start).toHaveBeenCalledOnce();
  });

  it("isolates a failed hold recheck and keeps the sweep running", async () => {
    mocks.findHeld.mockResolvedValueOnce([{ id: "held_a", projectId: "project_a" }]);
    mocks.findMany.mockResolvedValueOnce([queued({ id: "import_b", projectId: "project_b" })]);
    const access = requestAccess.assertRequestAccess
      .mockRejectedValueOnce(new Error("database timeout"))
      .mockResolvedValue(undefined);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toMatchObject({
      attempted: 1,
      failed: 1,
      stamped: 1,
    });
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ projectId: "project_b" }),
    );
    access.mockRestore();
    consoleError.mockRestore();
  });

  it("starts an eligible frozen queued import and stamps its workflow id", async () => {
    mocks.findMany.mockResolvedValue([queued({ workflowId: "stale_or_null" })]);
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 0,
      scanned: 1,
      skipped: 0,
      stamped: 1,
    });
    expect(mocks.start).toHaveBeenCalledWith({
      projectId: "project_1",
      property: "sc-domain:example.com",
      source: "gsc",
    });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      data: { workflowId: "workflow_1" },
      where: {
        id: "import_1",
        pausedReason: null,
        project: {
          searchInsightsPropertyRegistry: {
            some: { propertyKey: "sc-domain:example.com", status: "active" },
          },
        },
        state: "queued",
      },
    });
    expect(consoleInfo).toHaveBeenCalledWith("[search-insights] queued backfill started", {
      importId: "import_1",
      projectId: "project_1",
      source: "gsc",
      workflowId: "workflow_1",
    });
    consoleInfo.mockRestore();
  });

  it("uses a bounded deterministic query and excludes paused rows", async () => {
    await reconcileQueuedSearchInsightsImports({ batchSize: 7 });
    expect(mocks.findMany).toHaveBeenCalledWith({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: expect.any(Object),
      take: 7,
      where: {
        OR: [{ lastErrorClass: null }, { lastErrorClass: { not: "activation_required" } }],
        pausedReason: null,
        source: { in: ["gsc", "ga4"] },
        state: "queued",
      },
    });
  });

  it("starts an eligible row after a full batch of stale rows", async () => {
    const rows = [
      ...Array.from({ length: 25 }, (_, index) =>
        queued({ id: `stale_${index}`, property: `sc-domain:stale-${index}.example.com` }),
      ),
      queued({ id: "eligible" }),
    ];
    mocks.findMany.mockResolvedValueOnce(rows.slice(0, 25)).mockResolvedValueOnce(rows.slice(25));

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 0,
      scanned: 26,
      skipped: 25,
      stamped: 1,
    });
    expect(mocks.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: { id: "stale_24" }, skip: 1, take: 25 }),
    );
    expect(mocks.start).toHaveBeenCalledOnce();
    expect(mocks.start).toHaveBeenCalledWith({
      projectId: "project_1",
      property: "sc-domain:example.com",
      source: "gsc",
    });
  });

  it("bounds a sweep when every scanned row is stale", async () => {
    mocks.findMany.mockImplementation(({ cursor }) => {
      const page = Number(cursor?.id.split("_").at(-1) ?? -1) + 1;
      return Promise.resolve(
        Array.from({ length: 25 }, (_, index) => {
          const rowNumber = page * 25 + index;
          return queued({
            id: `stale_${rowNumber}`,
            property: `sc-domain:stale-${rowNumber}.example.com`,
          });
        }),
      );
    });

    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 0,
      failed: 0,
      scanned: 100,
      skipped: 100,
      stamped: 0,
    });
    expect(mocks.findMany).toHaveBeenCalledTimes(4);
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("skips a stale property but syncs a finished cursor rather than dropping it", async () => {
    mocks.findMany.mockResolvedValue([
      queued({ id: "done", cursorDate: new Date("2025-02-28") }),
      queued({ id: "stale", property: "sc-domain:old.example.com" }),
    ]);
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 0,
      scanned: 2,
      skipped: 1,
      stamped: 1,
    });
    // A finished backfill that is queued again is the Sync now button's request, so it gets an
    // incremental sync. Dropping it here would make that button do nothing at all.
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.startSync).toHaveBeenCalledWith({ projectId: "project_1" });
  });

  it("supports GA4 through its matching active connection", async () => {
    mocks.findMany.mockResolvedValue([queued({ property: "123456789", source: "ga4" })]);
    await reconcileQueuedSearchInsightsImports();
    expect(mocks.start).toHaveBeenCalledWith({
      projectId: "project_1",
      property: "123456789",
      source: "ga4",
    });
  });

  it("uses the active registry GA4 mapping in the guarded stamp", async () => {
    mocks.findMany.mockResolvedValue([queued({ property: "123456789", source: "ga4" })]);
    await reconcileQueuedSearchInsightsImports();
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          project: {
            searchInsightsPropertyRegistry: {
              some: { ga4PropertyId: "123456789", status: "active" },
            },
          },
        }),
      }),
    );
  });

  it("isolates starter failures and leaves failed rows eligible", async () => {
    mocks.findMany.mockResolvedValue([queued(), queued({ id: "import_2" })]);
    mocks.start
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce({ workflowId: "workflow_2" });
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 2,
      failed: 1,
      scanned: 2,
      skipped: 0,
      stamped: 1,
    });
    expect(mocks.updateMany).toHaveBeenCalledOnce();
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "import_2" }) }),
    );
  });

  it("does not stamp when the active property changes after the start", async () => {
    mocks.findMany.mockResolvedValue([queued()]);
    mocks.resolveGsc
      .mockResolvedValueOnce({ property: "sc-domain:example.com" })
      .mockResolvedValueOnce({ property: "sc-domain:new.example.com" });
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 0,
      scanned: 1,
      skipped: 1,
      stamped: 0,
    });
    expect(mocks.start).toHaveBeenCalledOnce();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(consoleInfo).not.toHaveBeenCalledWith(
      "[search-insights] queued backfill started",
      expect.anything(),
    );
    consoleInfo.mockRestore();
  });

  it("isolates a connection guard failure from the next row", async () => {
    mocks.findMany.mockResolvedValue([queued(), queued({ id: "import_2" })]);
    mocks.resolveGsc
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValue({ property: "sc-domain:example.com" });
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 1,
      scanned: 2,
      skipped: 0,
      stamped: 1,
    });
    expect(mocks.start).toHaveBeenCalledOnce();
  });

  it("does not count a guarded stamp rejected by a concurrent pause", async () => {
    mocks.findMany.mockResolvedValue([queued()]);
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(reconcileQueuedSearchInsightsImports()).resolves.toEqual({
      attempted: 1,
      failed: 0,
      scanned: 1,
      skipped: 1,
      stamped: 0,
    });
  });
});
