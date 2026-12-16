import { CapacityLimitError } from "@/lib/capacity/errors";
import { isOperationAccessDeniedError } from "@/lib/operations/access-error";
import "server-only";
import { ActionPaymentError } from "@/lib/action-payment/token";
import { getActionActor, ProjectNotFoundError } from "@/lib/actions/_shared";
import { recordAppAction } from "@/lib/activity/app-mutation";
import { appAdmissionErrorDetails } from "@/lib/api/admission-error-details";
import { budgetExhaustedResponse } from "@/lib/api/budget-exhausted";
import { ownProviderKeyRequiredResponse } from "@/lib/api/byok-required";
import { ApiConflictError, ApiInputError, ApiNotFoundError } from "@/lib/api/errors";
import { ACTIVATION_REQUIRED_DETAIL, errorResponse } from "@/lib/api/responses";
import { type Actor, AuthorizationError } from "@/lib/auth/authorize";
import { getSession } from "@/lib/auth/session";
import {
  BudgetExhaustedError,
  ProviderAllocationExhaustedError,
} from "@/lib/metering/admission-errors";
import { ProjectDomainRequiredError } from "@/lib/projects/tracked-domain";
import type { AdmissionErrorDetails } from "@/lib/providers/admission-error-details";
import {
  DeploymentAdmissionExhaustedError,
  OwnProviderKeyRequiredError,
} from "@/lib/providers/execution-extension-errors";
import { ProviderChainError } from "@/lib/rank-check/provider-chain-error";
import { LaunchRankCheckRunError, SampleProjectError } from "@/lib/rank-check/runs/launch-types";
import { PreviewTokenError } from "@/lib/rank-check/runs/preview-token";
import { CheckScheduleNotEmptyError } from "@/lib/rank-check/schedules/service";
import { scheduleActionStatus } from "@/lib/schedules/action-result";
import {
  DataSyncStateError,
  ScheduleMutationError,
  ScheduleReviewRequiredError,
  ScheduleReviewStaleError,
  ScheduleTransitionError,
} from "@/lib/schedules/errors";
import { ZodError } from "zod";

const CACHE_HEADERS = { "Cache-Control": "private, no-store" };
const APP_INSTANCE = "urn:bisibility:app:rank-check-runs:error";

type AppRouteHandler<TContext> = (
  request: Request,
  actor: Actor,
  context: TContext,
  onCommitted: () => void,
) => Promise<Response>;

function problem(
  code: Parameters<typeof errorResponse>[0],
  detail: string,
  status: number,
  details?: unknown,
) {
  return errorResponse(code, detail, status, {
    details,
    headers: CACHE_HEADERS,
    instance: APP_INSTANCE,
  });
}

function mappedError(
  error: unknown,
  admissionDetails?: AdmissionErrorDetails | null,
): Response | null {
  if (error instanceof CapacityLimitError)
    return errorResponse("plan_limit_reached", error.message, 403, {
      headers: CACHE_HEADERS,
      instance: APP_INSTANCE,
      problemDetails: error.toJSON(),
    });
  if (isOperationAccessDeniedError(error) && error.reason === "activation_required")
    return problem(error.reason, ACTIVATION_REQUIRED_DETAIL, 403);
  if (isOperationAccessDeniedError(error) && error.subscriptionRequired)
    return errorResponse(
      "subscription_required",
      "Paid access is required for this operation. Ask the project owner to activate a subscription.",
      403,
      { headers: CACHE_HEADERS, instance: APP_INSTANCE },
    );
  if (error instanceof ProviderChainError && error.fundingExhaustion)
    return mappedError(error.fundingExhaustion, admissionDetails);
  if (
    error instanceof ProviderChainError &&
    error.admissionExhaustion instanceof DeploymentAdmissionExhaustedError
  ) {
    return mappedError(error.admissionExhaustion, admissionDetails);
  }
  if (error instanceof OwnProviderKeyRequiredError) {
    return ownProviderKeyRequiredResponse(error, {
      headers: new Headers(CACHE_HEADERS),
      instance: APP_INSTANCE,
    });
  }
  if (error instanceof DeploymentAdmissionExhaustedError) {
    if (error.reason === "budget") {
      return budgetExhaustedResponse(
        { headers: new Headers(CACHE_HEADERS), instance: APP_INSTANCE },
        {
          detail: "Deployment spending budget is exhausted for this month.",
          scope: error.scope,
          reason: error.budgetReason,
          resetAt: error.resetAt,
          surface: error.surface ?? "app",
        },
      );
    }
    return errorResponse(
      "credits_exhausted",
      "Deployment credits are exhausted. Ask the project owner to add credits in Billing or connect their own provider key.",
      402,
      {
        headers: CACHE_HEADERS,
        instance: APP_INSTANCE,
        problemDetails: admissionDetails ?? { balance_cents: null },
      },
    );
  }
  if (error instanceof ProviderAllocationExhaustedError) {
    return budgetExhaustedResponse(
      { headers: new Headers(CACHE_HEADERS), instance: APP_INSTANCE },
      {
        surface: error.surface,
        scope: "connection",
        resetAt: error.resetAt,
        reason: error.budgetReason,
      },
    );
  }
  if (error instanceof BudgetExhaustedError) {
    return budgetExhaustedResponse(
      { headers: new Headers(CACHE_HEADERS), instance: APP_INSTANCE },
      {
        detail: error.message,
        reason: error.budget.reason,
        resetAt: error.budget.valuationIncomplete ? null : error.budget.resetAt,
        surface: "app",
      },
    );
  }
  if (error instanceof AuthorizationError) {
    return error.code === "unauthenticated"
      ? problem("unauthorized", error.message, 401)
      : problem("forbidden", error.message, 403);
  }
  if (error instanceof ProjectNotFoundError || error instanceof ApiNotFoundError) {
    return problem("not_found", error.message, 404);
  }
  if (error instanceof ApiInputError) {
    return problem(error.code, error.message, 400);
  }
  if (error instanceof ProjectDomainRequiredError) {
    return problem("project_domain_required", error.message, 422);
  }
  if (error instanceof SampleProjectError) {
    return problem("sample_project", error.message, 403);
  }
  if (error instanceof ZodError) {
    return problem("validation_failed", "Request validation failed.", 400, error.flatten());
  }
  if (error instanceof PreviewTokenError) {
    return problem("conflict", error.message, 409, { code: error.code });
  }
  if (error instanceof LaunchRankCheckRunError) {
    if (
      error.code === "measurement_policy_unconfigured" ||
      error.code === "measurement_policy_unsupported"
    )
      return problem("conflict", error.message, 409, {
        code: error.code,
        surface: "app",
        resolve: {
          rest: {
            method: "PUT",
            path: error.projectPublicId
              ? `/api/v1/projects/${error.projectPublicId}/measurement-policy`
              : "/api/v1/projects/{project_id}/measurement-policy",
          },
          mcp_tool: "configure_measurement_policy",
          docs_url: "https://bisibility.com/docs/api",
        },
      });
    if (error.code === "measurement_policy_capability_unsupported") {
      return problem("conflict", error.message, 422, { code: error.code, surface: "app" });
    }
    if (error.code === "cost_limit_exceeded") {
      // App routes never set max_cost_cents, so this code cannot arrive here; mapped defensively
      // so a future caller still gets the API's shape instead of a 500.
      return problem("cost_limit_exceeded", error.message, 422, {
        code: error.code,
        estimated_cost_cents: error.estimatedCostCents,
      });
    }
    if (error.code === "budget_exhausted") {
      return budgetExhaustedResponse(
        { headers: new Headers(CACHE_HEADERS), instance: APP_INSTANCE },
        { detail: error.message, reason: error.budgetReason, surface: "app" },
      );
    }
    return problem("provider_unavailable", error.message, 409, {
      code: error.code,
      surface: "app",
    });
  }
  if (error instanceof ApiConflictError) {
    return problem("conflict", error.message, 409);
  }
  if (error instanceof CheckScheduleNotEmptyError) {
    return problem("conflict", error.message, 409, { code: error.code });
  }
  if (error instanceof ScheduleReviewRequiredError || error instanceof ScheduleReviewStaleError) {
    return problem(
      error instanceof ScheduleReviewRequiredError ? "schedule_review_required" : "conflict",
      error.message,
      error instanceof ScheduleReviewRequiredError ? 428 : 409,
      { code: error.code, preview: error.preview },
    );
  }
  if (error instanceof ScheduleMutationError) {
    const status = scheduleActionStatus(error);
    const code =
      error instanceof ScheduleTransitionError
        ? "conflict"
        : error instanceof DataSyncStateError
          ? "validation_failed"
          : status === 404
            ? "not_found"
            : "validation_failed";
    return problem(code, error.message, status, { code: error.code });
  }
  if (error instanceof ActionPaymentError) {
    return problem(
      "provider_unavailable",
      "Payment quote is unavailable for this provider connection.",
      409,
      { code: error.reason },
    );
  }
  return null;
}

export function withAppRoute<TContext = undefined>(
  handler: AppRouteHandler<TContext>,
  options: {
    mutation?: boolean;
    mutationResult?: "changed" | "updated";
    explicitCommit?: boolean;
  } = {},
) {
  return async (request: Request, context?: TContext) => {
    let actor: Actor | null = null;
    let session: Awaited<ReturnType<typeof getSession>> = null;
    let committed = false;
    try {
      session = await getSession();
      if (!session) {
        throw new AuthorizationError("unauthenticated", "Authentication is required.");
      }
      actor = await getActionActor(session);
      const response = await handler(request, actor, context as TContext, () => {
        committed = true;
      });
      response.headers.set("Cache-Control", CACHE_HEADERS["Cache-Control"]);
      if (!options.explicitCommit && response.ok) {
        committed = options.mutationResult
          ? Boolean((await response.clone().json()).data?.[options.mutationResult])
          : true;
      }
      return response;
    } catch (error) {
      const details = await appAdmissionErrorDetails(error, actor);
      const response = mappedError(error, details);
      if (response) return response;
      console.error("[rank-check-runs] App route failed.", error);
      return problem("internal_server_error", "The request could not be completed.", 500);
    } finally {
      if (
        committed &&
        options.mutation &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)
      )
        recordAppAction(session);
    }
  };
}
