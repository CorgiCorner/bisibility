import type { Prisma } from "@/lib/generated/prisma/client";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { beforeEach, expect, test, vi } from "vitest";
import type { ModelAttempt } from "./admission-storage";
import { input } from "./contract-fixtures.test-support";
import { executeModelPlayground } from "./execute";
import { ModelAdmissionRefusal } from "./payment";
import type { ModelConnectionResolution, ModelPlaygroundRuntime } from "./runtime-contract";

// Durable worker and recovery dispatch: the worker and recovery consume admitted attempts. A
// account without request access is skipped with a recorded activation_required refusal and no provider
// request, without throwing, so the worker moves on to other runs.

const m = vi.hoisted(() => ({
  request: vi.fn(),
  inTransaction: vi.fn(),
  refuse: vi.fn(),
  quote: vi.fn(),
  transport: vi.fn(),
}));
vi.mock("@/lib/operations/access-extension", () => ({
  assertRequestAccess: m.request,
  assertRequestAccessInTransaction: m.inTransaction,
}));
vi.mock("./admission-storage", async (original) => ({
  ...(await original<typeof import("./admission-storage")>()),
  readModelPaymentQuote: m.quote,
}));
vi.mock("./execution-storage", async (original) => ({
  ...(await original<typeof import("./execution-storage")>()),
  refuseUnstartedModelColumn: m.refuse,
  claimModelDispatch: async (
    db: unknown,
    _identity: unknown,
    _id: string,
    mark: (value: unknown) => Promise<void>,
  ) => mark(db),
}));
const tx = { $queryRaw: vi.fn(async () => []) } as unknown as Prisma.TransactionClient;
vi.mock("@/lib/provider-usage/model-request-journal", async (original) => ({
  ...(await original<typeof import("@/lib/provider-usage/model-request-journal")>()),
  // The real journal runs this read inside the dispatch fence transaction.
  createModelRequestJournal: (
    _db: unknown,
    ports: { readCurrent: (client: Prisma.TransactionClient) => Promise<unknown> },
  ) => ({ beforeDispatch: async () => ports.readCurrent(tx), settle: vi.fn() }),
}));
vi.mock("./recovery", () => ({
  recoverModelPlayground: vi.fn(async () => undefined),
  finalizeModelPlaygroundExecution: vi.fn(async () => false),
}));
vi.mock("./report-finalize", () => ({ finalizeModelPlaygroundReport: vi.fn() }));

const free = () => new OperationAccessDeniedError({ reason: "activation_required" });
const access = { actorId: "actor", projectId: "project", principal: "owner", namespace: "ns" };
const draft = input();
const attempt = {
  id: "attempt-1",
  quoteId: "quote-1",
  rootColumnId: draft.columns[0].columnId,
  dispatched: false,
  refusalReason: null,
  binding: { column: draft.columns[0] },
} as unknown as ModelAttempt;

function connection(): ModelConnectionResolution {
  return {
    id: "internal",
    credentialVersion: "v",
    accountDigest: "a".repeat(64),
    apiKey: "fixture-key",
    adapter: {
      // A real adapter fences dispatch before it opens the provider transport.
      generate: vi.fn(async (_context, request, observer) => {
        await observer.beforeDispatch(request.operationKey);
        m.transport();
        throw new Error("unreachable in this fixture");
      }),
    },
    catalog: {},
  } as unknown as ModelConnectionResolution;
}

function runtime(resolve: ModelPlaygroundRuntime["resolve"]): ModelPlaygroundRuntime {
  return {
    db: { $transaction: async (work: (client: typeof tx) => unknown) => work(tx) },
    authorize: async () => access,
    resolve,
  } as unknown as ModelPlaygroundRuntime;
}

const execution = { runId: "run-1", projectId: "project", attempts: [attempt] };

beforeEach(() => {
  vi.clearAllMocks();
  m.request.mockResolvedValue(undefined);
  m.inTransaction.mockResolvedValue(undefined);
  m.quote.mockResolvedValue({ quote: { context: { ...access, input: draft } } });
  m.refuse.mockImplementation(async (_db, _identity, refused, reason) => ({
    attemptId: refused.id,
    state: "refused",
    reason,
  }));
});

test("a worker catalog cache miss for an account without request access records activation_required", async () => {
  const resolve = vi.fn(async () => {
    throw new ModelAdmissionRefusal("activation_required");
  });
  const results = await executeModelPlayground(runtime(resolve), {
    ...execution,
    delivery: "worker",
  });
  expect(results).toEqual([
    { attemptId: "attempt-1", state: "refused", reason: "activation_required" },
  ]);
  expect(m.refuse).toHaveBeenCalledOnce();
  expect(m.refuse.mock.calls[0][3]).toBe("activation_required");
  expect(m.transport).not.toHaveBeenCalled();
});

test("the dispatch fence refuses an account without request access with a cached catalog before the transport", async () => {
  m.inTransaction.mockRejectedValue(free());
  const ready = connection();
  const results = await executeModelPlayground(runtime(vi.fn(async () => ready)), {
    ...execution,
    delivery: "worker",
  });
  expect(m.inTransaction).toHaveBeenCalledWith(tx, "project");
  expect(results).toEqual([
    { attemptId: "attempt-1", state: "refused", reason: "activation_required" },
  ]);
  expect(ready.adapter.generate).toHaveBeenCalledOnce();
  expect(m.transport).not.toHaveBeenCalled();
});

test("a paid attempt passes the fence gate and meets the usual live checks", async () => {
  const ready = connection();
  const results = await executeModelPlayground(runtime(vi.fn(async () => ready)), {
    ...execution,
    delivery: "worker",
  });
  expect(m.inTransaction).toHaveBeenCalledWith(tx, "project");
  expect(results[0]?.reason).not.toBe("activation_required");
});
