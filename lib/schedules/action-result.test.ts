import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/api/responses";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { describe, expect, it, vi } from "vitest";
import { withScheduleActionResult } from "./action-result";

vi.mock("@/lib/capacity/notice-store", () => ({ publishCapacityNotice: vi.fn() }));

describe("schedule action activation refusal", () => {
  it("returns the activation detail, not the generic operation text", async () => {
    await expect(
      withScheduleActionResult(async () => {
        throw new OperationAccessDeniedError({ reason: "activation_required" });
      }),
    ).resolves.toEqual({
      ok: false,
      error: { code: "activation_required", message: ACTIVATION_REQUIRED_DETAIL, status: 403 },
    });
  });
  it("keeps other access refusals on their existing path", async () => {
    const error = new OperationAccessDeniedError({ subscriptionRequired: true });
    await expect(
      withScheduleActionResult(async () => {
        throw error;
      }),
    ).rejects.toBe(error);
  });
});
