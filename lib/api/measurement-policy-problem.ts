import {
  DefinitionConflictError,
  DefinitionUnavailableError,
} from "@/lib/measurement-definitions/errors";
import { LaunchRankCheckRunError, SampleProjectError } from "@/lib/rank-check/runs/launch-types";
import { budgetExhaustedResponse } from "./budget-exhausted";
import { errorResponse } from "./responses";

export function measurementPolicyErrorResponse(error: unknown, headers: Headers, instance: string) {
  if (error instanceof SampleProjectError) {
    return errorResponse("sample_project", error.message, 403, { headers, instance });
  }
  if (error instanceof DefinitionConflictError) {
    return errorResponse("conflict", error.message, 409, {
      headers,
      instance,
      problemDetails: {
        code: error.code,
        current_policy_epoch: error.currentPolicyEpoch,
      },
    });
  }
  if (error instanceof DefinitionUnavailableError) {
    return errorResponse("service_unavailable", error.message, 503, {
      headers,
      instance,
      problemDetails: { code: error.code },
    });
  }
  if (error instanceof LaunchRankCheckRunError) {
    if (
      error.code === "measurement_policy_unconfigured" ||
      error.code === "measurement_policy_unsupported"
    ) {
      return errorResponse("conflict", error.message, 409, {
        headers,
        instance,
        problemDetails: {
          code: error.code,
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
        },
      });
    }
    if (error.code === "measurement_policy_capability_unsupported") {
      return errorResponse("validation_failed", error.message, 422, {
        headers,
        instance,
        problemDetails: { code: error.code },
      });
    }
    if (error.code === "budget_exhausted") {
      return budgetExhaustedResponse(
        { headers, instance },
        {
          surface: "programmatic",
          reason: error.budgetReason,
        },
      );
    }
    if (error.code === "cost_limit_exceeded") {
      return errorResponse("cost_limit_exceeded", error.message, 422, {
        headers,
        instance,
        problemDetails: { estimated_cost_cents: error.estimatedCostCents },
      });
    }
    return errorResponse("provider_unavailable", error.message, 409, { headers, instance });
  }
  return null;
}
