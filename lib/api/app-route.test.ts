import { CapacityLimitError } from "@/lib/capacity/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getActionActor: vi.fn(),
  getSession: vi.fn(),
  admissionDetails: vi.fn(),
  rankUsesNativeUnits: vi.fn(),
  quoteReservations: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/actions/_shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/_shared")>();
  return { ...actual, getActionActor: mocks.getActionActor };
});
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/providers/execution-extension", () => ({
  deploymentRankUsesNativeUnits: mocks.rankUsesNativeUnits,
  quoteDeploymentRankReservations: mocks.quoteReservations,
}));
vi.mock("@/lib/providers/admission-error-details", () => ({
  loadAdmissionErrorDetails: mocks.admissionDetails,
}));
vi.mock("@/lib/rank-check/schedules/service", () => ({
  CheckScheduleNotEmptyError: class CheckScheduleNotEmptyError extends Error {
    readonly code = "check_schedule_not_empty";

    constructor() {
      super("Move or remove all keywords before deleting this schedule.");
      this.name = "CheckScheduleNotEmptyError";
    }
  },
}));

import { ActionPaymentError } from "@/lib/action-payment/token";
import { ProjectNotFoundError } from "@/lib/actions/_shared";
import { ApiConflictError, ApiInputError, ApiNotFoundError } from "@/lib/api/errors";
import { AuthorizationError } from "@/lib/auth/authorize";
import type { Prisma } from "@/lib/generated/prisma/client";
import { OperationAccessDeniedError } from "@/lib/operations/access-error";
import { ProviderAllocationExhaustedError } from "@/lib/provider-usage/enforcement";
import {
  DeploymentAdmissionExhaustedError,
  OwnProviderKeyRequiredError,
} from "@/lib/providers/execution-extension-errors";
import { BudgetExhaustedError } from "@/lib/rank-check/budget";
import { ProviderChainError } from "@/lib/rank-check/provider-chain-error";
import { quoteRankRunReservationForLaunch } from "@/lib/rank-check/runs/launch-preflight";
import { LaunchRankCheckRunError } from "@/lib/rank-check/runs/launch-types";
import { PreviewTokenError } from "@/lib/rank-check/runs/preview-token";
import { CheckScheduleNotEmptyError } from "@/lib/rank-check/schedules/service";
import {
  DataSyncStateError,
  ScheduleTransitionError,
  scheduleNotFound,
} from "@/lib/schedules/errors";
import { z } from "zod";
import { withAppRoute } from "./app-route";

const request = new Request("https://example.com/api/rank-check-runs");

describe("withAppRoute", () => {
  it("returns an activation problem before the legacy subscription mapping", async () => {
    const response = await withAppRoute(async () => {
      throw new OperationAccessDeniedError({
        reason: "activation_required",
        subscriptionRequired: true,
      });
    })(request);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "activation_required",
      type: "https://bisibility.com/problems/activation-required",
    });
  });

  it("returns typed capacity details from the app HTTP boundary", async () => {
    const details = {
      dimension: "scheduledKeywords",
      used: 100,
      limit: 100,
      requested: 1,
      scope: "account" as const,
    };
    const response = await withAppRoute(async () => {
      throw new CapacityLimitError(details);
    })(new Request("https://example.com/api/check-schedules"));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "plan_limit_reached", details });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: "user_1" } });
    mocks.getActionActor.mockResolvedValue({ id: "user_1" });
    mocks.admissionDetails.mockResolvedValue(null);
    mocks.rankUsesNativeUnits.mockResolvedValue(false);
  });

  it("maps a mixed provider chain ending in funding exhaustion to an app budget refusal", async () => {
    const funding = new BudgetExhaustedError({
      projectId: "project_1",
      capCents: 0,
      spentCents: 0,
      fundingSource: "byok",
    });
    const chain = new ProviderChainError(
      [
        { provider: "primary", message: "Unavailable" },
        { provider: "secondary", message: funding.message, reason: "funding_exhausted" },
      ],
      undefined,
      funding,
    );
    const response = await withAppRoute(async () => {
      throw chain;
    })(request);
    expect(response.status).toBe(429);
    expect((await response.json()).details).toMatchObject({ surface: "app" });
  });

  it("rejects a missing session before resolving the actor", async () => {
    mocks.getSession.mockResolvedValue(null);
    const response = await withAppRoute(async () => new Response())(request);

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.getActionActor).not.toHaveBeenCalled();
  });

  it("passes the actor and applies private no-store to successful responses", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const response = await withAppRoute(handler)(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(handler).toHaveBeenCalledWith(
      request,
      { id: "user_1" },
      undefined,
      expect.any(Function),
    );
  });

  it("preserves app project budget surface and the authoritative reset", async () => {
    const resetAt = new Date(Date.now() + 60_000);
    const response = await withAppRoute(async () => {
      throw new BudgetExhaustedError({
        projectId: "private-project",
        capCents: 10,
        spentCents: 10,
        resetAt,
      });
    })(request);
    expect((await response.json()).details).toMatchObject({
      surface: "app",
      resets_at: resetAt.toISOString(),
    });
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it.each([
    [new AuthorizationError("forbidden"), 403],
    [new ProjectNotFoundError(), 404],
    [new ApiNotFoundError("Run not found."), 404],
    [new ApiInputError("Bad input."), 400],
    [new ApiConflictError("Conflict."), 409],
    [new PreviewTokenError("expired"), 409],
    [new LaunchRankCheckRunError("budget_exhausted"), 429],
    [z.string().safeParse(1).error, 400],
  ])("maps an expected failure to %s", async (failure, status) => {
    const response = await withAppRoute(async () => {
      throw await failure;
    })(request);

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).instance).toBe("urn:bisibility:app:rank-check-runs:error");
  });

  it("returns the reset time and retry header for an app launch budget refusal", async () => {
    const response = await withAppRoute(async () => {
      throw new LaunchRankCheckRunError("budget_exhausted");
    })(request);

    expect(response.status).toBe(429);
    const body = await response.json();
    expect(body).toMatchObject({
      type: "https://bisibility.com/problems/budget_exhausted",
      details: { surface: "app", resets_at: expect.any(String) },
    });
    const reset = new Date(body.details.resets_at);
    expect(reset.getUTCDate()).toBe(1);
    expect(reset.getUTCHours()).toBe(0);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(response.headers.get("RateLimit-Reset")).toBe(response.headers.get("Retry-After"));
  });

  it.each([
    new ProviderAllocationExhaustedError("connection_1", "app"),
    new BudgetExhaustedError({ projectId: "project_1", capCents: 1, spentCents: 1 }),
  ])("keeps a real launch reservation refusal at 429", async (failure) => {
    mocks.quoteReservations.mockRejectedValueOnce(failure);
    const response = await withAppRoute(async () => {
      await quoteRankRunReservationForLaunch(
        {
          // An unflagged owner: the launch keeps its hosted reservation path.
          billingAccess: { findUnique: async () => null },
          project: { findUnique: async () => ({ ownerId: "owner_1" }) },
        } as unknown as Prisma.TransactionClient,
        {
          connection: {
            id: "connection_1",
            provider: "dataforseo",
            credentialSource: "hosted",
            credentialsEncrypted: null,
            costPerCheckCents: null,
            rateContext: undefined,
          },
          projectId: "project_1",
          source: "app",
          targets: [{ keywordId: "keyword_1", cost: 1, depth: 10 }],
        },
      );
      return new Response();
    })(request);
    expect(mocks.rankUsesNativeUnits).toHaveBeenCalledExactlyOnceWith("dataforseo");
    expect(mocks.quoteReservations).toHaveBeenCalledOnce();
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      details: { surface: "app", resets_at: expect.any(String) },
      type: "https://bisibility.com/problems/budget_exhausted",
    });
  });

  it("maps an own-key refusal in session app routes to byok_required", async () => {
    const response = await withAppRoute(async () => {
      throw new OwnProviderKeyRequiredError({ capability: "rank_check", provider: "serpapi" });
    })(request);
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({
      details: { capability: "rank_check", provider: "serpapi" },
      type: "https://bisibility.com/problems/byok_required",
    });
  });

  it("maps deployment admission in session app routes", async () => {
    const balance = await withAppRoute(async () => {
      throw new DeploymentAdmissionExhaustedError();
    })(request);
    expect(balance.status).toBe(402);
    expect(balance.headers.get("cache-control")).toBe("private, no-store");
    await expect(balance.json()).resolves.toMatchObject({
      type: "https://bisibility.com/problems/credits_exhausted",
    });

    const cap = await withAppRoute(async () => {
      throw new DeploymentAdmissionExhaustedError("budget", { scope: "wallet" });
    })(request);
    expect(cap.status).toBe(429);
    await expect(cap.json()).resolves.toMatchObject({
      details: { scope: "wallet", surface: "app", resets_at: expect.any(String) },
    });
    expect(cap.headers.get("Retry-After")).toBeTruthy();

    const legacy = await withAppRoute(async () => {
      throw new DeploymentAdmissionExhaustedError("budget", { surface: "app" });
    })(request);
    expect(legacy.status).toBe(429);
    expect((await legacy.json()).details.scope).toBeUndefined();
  });

  it("maps an own exhausted budget consistently with the API error mapper", async () => {
    const response = await withAppRoute(async () => {
      throw new BudgetExhaustedError({
        projectId: "project_1",
        capCents: 1,
        spentCents: 1,
        resetAt: new Date("2026-11-01T00:00:00.000Z"),
      });
    })(request);

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    await expect(response.json()).resolves.toMatchObject({
      details: { surface: "app", resets_at: "2026-11-01T00:00:00.000Z" },
      type: "https://bisibility.com/problems/budget_exhausted",
    });
  });

  it.each(["own", "hosted"])("maps %s missing budgets in app routes", async (kind) => {
    const error =
      kind === "own"
        ? new BudgetExhaustedError({
            projectId: "project_1",
            capCents: 0,
            spentCents: 0,
            reason: "budget_missing",
          })
        : new DeploymentAdmissionExhaustedError("budget", { budgetReason: "budget_missing" });
    const response = await withAppRoute(async () => {
      throw error;
    })(request);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeNull();
    const body = await response.json();
    expect(body.details).toMatchObject({ reason: "budget_missing" });
    expect(body.detail).toContain("configure a monthly budget");
  });

  it("adds owner details for a trusted admission in a session app route", async () => {
    mocks.admissionDetails.mockResolvedValue({
      balance_cents: 4,
      top_up_url: "/app/prj_a00000000000000000000000/settings/billing",
    });
    const response = await withAppRoute(async () => {
      throw new DeploymentAdmissionExhaustedError("balance", { projectId: "project_1" });
    })(request);
    expect(response.status).toBe(402);
    expect(mocks.admissionDetails).toHaveBeenCalledWith("project_1", null, "user_1");
    await expect(response.json()).resolves.toMatchObject({
      details: { balance_cents: 4 },
    });
  });

  it("logs and contains an unexpected failure", async () => {
    const error = new Error("unexpected");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await withAppRoute(async () => {
      throw error;
    })(request);

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith("[rank-check-runs] App route failed.", error);
    log.mockRestore();
  });

  it("maps non-empty schedule deletion to a coded conflict response", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await withAppRoute(async () => {
      throw new CheckScheduleNotEmptyError();
    })(request);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        detail: "Move or remove all keywords before deleting this schedule.",
        errors: { code: "check_schedule_not_empty" },
        status: 409,
        title: "Conflict",
      }),
    );
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it.each([
    [new ScheduleTransitionError(), 409, "schedule_transition_invalid"],
    [new DataSyncStateError("search_console"), 422, "data_sync_state_unsupported"],
    [scheduleNotFound(), 404, "schedule_not_found"],
  ] as const)("maps %s to a coded schedule response", async (error, status, code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await withAppRoute(async () => {
      throw error;
    })(request);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(expect.objectContaining({ errors: { code }, status }));
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("budget regression: preserves a launch missing-budget reason without reset advice", async () => {
    const response = await withAppRoute(async () => {
      throw new LaunchRankCheckRunError("budget_exhausted", undefined, "budget_missing");
    })(request);
    expect(response.status).toBe(429);
    const body = await response.json();
    expect(body.type).toBe("https://bisibility.com/problems/budget_exhausted");
    expect(body.details.reason).toBe("budget_missing");
    expect(body.detail).toContain("configure a monthly budget");
    expect(body.details.resets_at).toBeUndefined();
    expect(response.headers.get("Retry-After")).toBeNull();
    expect(response.headers.get("RateLimit-Reset")).toBeNull();
  });

  it("maps ActionPaymentError to a 409 provider_unavailable problem response", async () => {
    const response = await withAppRoute(async () => {
      throw new ActionPaymentError("payment_unavailable");
    })(request);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        errors: { code: "payment_unavailable" },
        status: 409,
        type: "https://bisibility.com/problems/provider_unavailable",
      }),
    );
  });
});
