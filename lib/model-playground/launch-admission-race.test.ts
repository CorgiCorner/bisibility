import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/operations/access-error";
import { beforeEach, expect, test, vi } from "vitest";
import { admitAndCreateModelRun } from "./launch-admission";
import type { ModelPlaygroundRuntime } from "./runtime-contract";

// Request access can end between the launch gate and admission. The refusal then keeps the
// activation answer instead of the generic advice to refresh the estimate.

const admission = vi.hoisted(() => ({ admit: vi.fn() }));
vi.mock("./admission", () => ({ admitModelRun: admission.admit }));
vi.mock("./store", () => ({ createModelPlaygroundStore: vi.fn() }));

const access = { actorId: "actor", projectId: "project", principal: "owner", namespace: "fixture" };
const request = { previewId: crypto.randomUUID(), configHash: "a".repeat(64) };

function runtime() {
  return { db: { $transaction: vi.fn() }, resolve: vi.fn() } as unknown as ModelPlaygroundRuntime;
}

beforeEach(() => vi.clearAllMocks());

test.each([true, false])(
  "an admission refused for activation answers activation_required (quote invalidated: %s)",
  async (quoteInvalidated) => {
    admission.admit.mockResolvedValue({
      kind: "not_dispatched",
      reason: "activation_required",
      quoteInvalidated,
    });
    const r = runtime();
    await expect(
      admitAndCreateModelRun(r, access as never, request, new Map(), undefined, false),
    ).resolves.toEqual({ kind: "activation_required", message: ACTIVATION_REQUIRED_DETAIL });
    expect(r.db.$transaction).not.toHaveBeenCalled();
  },
);

test("other admission refusals keep the refresh advice", async () => {
  admission.admit.mockResolvedValue({
    kind: "not_dispatched",
    reason: "configuration_changed",
    quoteInvalidated: true,
  });
  await expect(
    admitAndCreateModelRun(runtime(), access as never, request, new Map(), undefined, false),
  ).resolves.toEqual({
    kind: "not_dispatched",
    reason: "configuration_changed",
    quoteInvalidated: true,
    message: "The run was not started. Refresh the estimate and try again.",
  });
});
