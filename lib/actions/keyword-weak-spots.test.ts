import { APP_REQUEST_ORIGIN } from "@/lib/provider-usage/surface";
import { ProviderCallError } from "@/lib/providers/call-error";
import { DeploymentAdmissionExhaustedError } from "@/lib/providers/execution-extension-errors";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findKeywordWeakSpotsAction } from "./keyword-weak-spots";

const mocks = vi.hoisted(() => ({
  achievement: vi.fn(),
  actor: { id: "user_1" },
  capture: vi.fn(),
  find: vi.fn(),
  record: vi.fn(),
  requireScope: vi.fn(),
}));

vi.mock("@/lib/keyword-research/weak-spots-service", () => ({ findKeywordWeakSpots: mocks.find }));
vi.mock("@/lib/achievements/record-use", () => ({ withAchievementUse: mocks.achievement }));
vi.mock("@/lib/activity/app-mutation", () => ({ recordAppAction: mocks.record }));
vi.mock("@/lib/challenge-report/capture-project-work", () => ({
  captureProjectWork: mocks.capture,
}));
vi.mock("./_shared", () => ({
  getActionActor: vi.fn(async () => mocks.actor),
  parseActionInput: (schema: { parse: (input: unknown) => unknown }, input: unknown) =>
    schema.parse(input),
  requireProjectScope: mocks.requireScope,
}));

const input = { keywords: [" red shoes "], projectId: "prj_1" };
const done = { cachedCount: 0, checkedCount: 1, failedCount: 0, ok: true, rows: [] };

describe("findKeywordWeakSpotsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireScope.mockResolvedValue({ id: "project_1" });
    mocks.find.mockResolvedValue(done);
    mocks.achievement.mockImplementation((_actor, _operation, _estimate, run) => run());
  });

  it.each([true, false])("reports practice use, estimate %s", async (estimateOnly) => {
    await findKeywordWeakSpotsAction({ ...input, estimateOnly });
    expect(mocks.achievement).toHaveBeenCalledExactlyOnceWith(
      "user_1",
      "findKeywordWeakSpots",
      estimateOnly,
      expect.any(Function),
    );
  });

  it("uses the project scope of keyword research and requires payment for a real check", async () => {
    await expect(findKeywordWeakSpotsAction(input)).resolves.toEqual(done);
    expect(mocks.requireScope).toHaveBeenCalledWith(mocks.actor, "create", "prj_1", {
      type: "keyword",
    });
    expect(mocks.find).toHaveBeenCalledWith({
      actorId: "user_1",
      estimateOnly: false,
      fresh: false,
      keywords: ["red shoes"],
      origin: APP_REQUEST_ORIGIN,
      projectId: "project_1",
      requirePayment: true,
    });
    expect(mocks.record).toHaveBeenCalledExactlyOnceWith(mocks.actor);
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("user_1", "project_1");
  });

  it("does not read anything when the project is not allowed", async () => {
    mocks.requireScope.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(findKeywordWeakSpotsAction(input)).rejects.toThrow("Forbidden");
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it.each([
    { cachedCount: 1, checkCount: 0, costCents: 0, estimate: true, ok: true },
    { ...done, cachedCount: 1, checkedCount: 0 },
    { ok: false, reason: "in_progress" },
  ])("records no activity for %o", async (outcome) => {
    mocks.find.mockResolvedValue(outcome);
    await expect(findKeywordWeakSpotsAction(input)).resolves.toEqual(outcome);
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("asks for no payment when it only estimates", async () => {
    await findKeywordWeakSpotsAction({ ...input, estimateOnly: true });
    expect(mocks.find.mock.calls[0][0]).toMatchObject({ requirePayment: false });
  });

  it("rejects an empty list and more than 100 keywords", async () => {
    const keywords = Array.from({ length: 101 }, (_, index) => `phrase ${index}`);
    await expect(findKeywordWeakSpotsAction({ ...input, keywords })).rejects.toThrow();
    await expect(findKeywordWeakSpotsAction({ ...input, keywords: [] })).rejects.toThrow();
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("returns budget and account refusals as outcomes and rethrows unknown errors", async () => {
    mocks.find.mockRejectedValueOnce(
      new DeploymentAdmissionExhaustedError("budget", { budgetReason: "budget_missing" }),
    );
    await expect(findKeywordWeakSpotsAction(input)).resolves.toMatchObject({
      ok: false,
      reason: "budget_exhausted",
    });
    mocks.find.mockRejectedValueOnce(
      new ProviderCallError("raw provider text", 7, "provider_account_restricted"),
    );
    await expect(findKeywordWeakSpotsAction(input)).resolves.toEqual({
      costCents: 7,
      ok: false,
      reason: "account_restricted",
    });
    mocks.find.mockRejectedValueOnce(new Error("Unexpected"));
    await expect(findKeywordWeakSpotsAction(input)).rejects.toThrow("Unexpected");
  });
});
