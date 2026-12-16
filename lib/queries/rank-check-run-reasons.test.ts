import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), itemFindMany: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    rankCheck: { findMany: mocks.findMany },
    rankCheckRunItem: { findMany: mocks.itemFindMany },
  },
}));

import { rankRunDeferralReasons, rankRunFailureReasons } from "./rank-check-run-reasons";

beforeEach(() => {
  mocks.findMany.mockReset();
  mocks.itemFindMany.mockReset();
});
it("projects distinct typed reasons only for the requested project and runs", async () => {
  mocks.findMany.mockResolvedValue([
    { run: { publicId: "run-a" }, deferredReason: "provider_account_blocked" },
    { run: { publicId: "run-a" }, deferredReason: "usage_unconfirmed" },
    { run: { publicId: "run-b" }, deferredReason: "provider_account_blocked" },
  ]);
  const result = await rankRunDeferralReasons("project", ["run-a", "run-b"]);
  expect(result.get("run-a")).toEqual(["provider_account_blocked", "usage_unconfirmed"]);
  expect(result.get("run-b")).toEqual(["provider_account_blocked"]);
  expect(mocks.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        status: "deferred",
        run: { projectId: "project", publicId: { in: ["run-a", "run-b"] }, deletedAt: null },
      },
    }),
  );
});

it("aggregates and sorts failure and blocked reasons across run items", async () => {
  mocks.itemFindMany.mockResolvedValue([
    {
      status: "failed",
      blockedReason: null,
      rankCheck: { errorCode: "provider_usage_unconfirmed" },
      run: { publicId: "run-a" },
    },
    {
      status: "blocked",
      blockedReason: "send_unconfirmed",
      rankCheck: null,
      run: { publicId: "run-a" },
    },
    {
      status: "failed",
      blockedReason: null,
      rankCheck: { errorCode: "provider_usage_unconfirmed" },
      run: { publicId: "run-a" },
    },
    {
      status: "failed",
      blockedReason: null,
      rankCheck: { errorCode: null },
      run: { publicId: "run-b" },
    },
  ]);

  const result = await rankRunFailureReasons("project", ["run-a", "run-b"]);
  expect(result.get("run-a")).toEqual([
    { code: "provider_usage_unconfirmed", count: 2 },
    { code: "send_unconfirmed", count: 1 },
  ]);
  expect(result.get("run-b")).toEqual([{ code: "unknown_error", count: 1 }]);
});
