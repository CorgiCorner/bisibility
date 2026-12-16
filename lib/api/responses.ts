import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/operations/access-error";
import type { ScheduleMutationCode } from "@/lib/schedules/errors";
import { NextResponse } from "next/server";

export { ACTIVATION_REQUIRED_DETAIL };
export const ACTIVATION_REQUIRED_TYPE = "https://bisibility.com/problems/activation-required";
export const PLATFORM_PROPERTY_TYPE = "https://bisibility.com/problems/platform_property";

export type ApiErrorCode =
  | "activation_required"
  | ScheduleMutationCode
  | "bad_request"
  | "budget_exhausted"
  | "byok_required"
  | "conflict"
  | "credits_exhausted"
  | "cost_limit_exceeded"
  | "forbidden"
  | "internal_server_error"
  | "invalid_cursor"
  | "invalid_public_id"
  | "lookup_in_progress"
  | "method_not_allowed"
  | "not_found"
  | "project_domain_required"
  | "project_read_only"
  | "provider_unavailable"
  | "weekly_request_cap_reached"
  | "rate_limited"
  | "schedule_review_required"
  | "scheduler_unavailable"
  | "data_sync_connection_required"
  | "self_import"
  | "sample_project"
  | "snapshot_expired"
  | "plan_limit_reached"
  | "platform_property"
  | "subscription_required"
  | "saved_view_conflict"
  | "service_unavailable"
  | "unauthorized"
  | "unsupported_api_version"
  | "unsupported_target"
  | "unsupported_location"
  | "validation_failed";

export type ApiMeta = Record<string, unknown>;

export type ApiEnvelope<T> = {
  data: T;
  meta?: ApiMeta;
};

export type ProblemDetails = {
  code?: ApiErrorCode;
  subscriptionRequired?: boolean;
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  docs_url: string;
  errors?: unknown;
  details?: Record<string, unknown>;
};

type ApiResponseInit = {
  details?: unknown;
  headers?: HeadersInit;
  instance?: string;
  meta?: ApiMeta;
  problemDetails?: Record<string, unknown>;
  status?: number;
};

const docsBaseUrl = "https://bisibility.com/docs/api/errors";

const errorTitles = {
  activation_required: "Activation required",
  bad_request: "Bad request",
  budget_exhausted: "Budget exhausted",
  byok_required: "Own provider key required",
  conflict: "Conflict",
  credits_exhausted: "Credits exhausted",
  cost_limit_exceeded: "Cost limit exceeded",
  forbidden: "Forbidden",
  internal_server_error: "Internal server error",
  invalid_cursor: "Invalid cursor",
  invalid_public_id: "Invalid public ID",
  lookup_in_progress: "Lookup in progress",
  method_not_allowed: "Method not allowed",
  not_found: "Not found",
  project_domain_required: "Project domain required",
  project_read_only: "Project read-only",
  sample_project: "Sample project",
  provider_unavailable: "Provider unavailable",
  weekly_request_cap_reached: "Weekly request capacity reached",
  rate_limited: "Rate limit exceeded",
  data_sync_state_only: "Data sync state only",
  data_sync_state_unsupported: "Data sync state unsupported",
  schedule_command_required: "Schedule command required",
  schedule_create_unsupported: "Schedule creation unsupported",
  schedule_local_approval_required: "Local recurring approval required",
  schedule_local_conflict: "Local schedule conflict",
  schedule_local_forbidden: "Local schedule forbidden",
  schedule_local_invalid: "Invalid local schedule command",
  schedule_not_found: "Schedule not found",
  schedule_project_required: "Schedule project required",
  schedule_review_gate_required: "Schedule review gate required",
  schedule_review_invalid: "Invalid schedule review",
  schedule_review_stale: "Schedule review stale",
  schedule_transition_invalid: "Invalid schedule transition",
  schedule_review_required: "Schedule review required",
  scheduler_unavailable: "Scheduler unavailable",
  data_sync_connection_required: "Data sync connection required",
  self_import: "Self import blocked",
  snapshot_expired: "Snapshot expired",
  plan_limit_reached: "Capacity limit reached",
  platform_property: "Website property required",
  subscription_required: "Paid access required",
  saved_view_conflict: "Conflict",
  service_unavailable: "Service unavailable",
  unauthorized: "Unauthorized",
  unsupported_api_version: "Unsupported API version",
  unsupported_target: "Unsupported target",
  unsupported_location: "Unsupported location",
  validation_failed: "Validation failed",
} satisfies Record<ApiErrorCode, string>;

export function jsonResponse<T>(body: T, init: ResponseInit = {}) {
  return NextResponse.json(body, init);
}

export function textResponse(body: string, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "text/plain; charset=utf-8");

  return new NextResponse(body, { ...init, headers });
}

export function dataResponse<T>(data: T, init: ApiResponseInit = {}) {
  const body: ApiEnvelope<T> = init.meta ? { data, meta: init.meta } : { data };

  return jsonResponse(body, { headers: init.headers, status: init.status ?? 200 });
}

export function listResponse<T>(data: T[], nextCursor: string | null, init: ApiResponseInit = {}) {
  return dataResponse(data, {
    ...init,
    meta: { ...init.meta, next_cursor: nextCursor },
  });
}

export function resourceResponse<T>(resource: T, init: ApiResponseInit = {}) {
  return jsonResponse(resource, { headers: init.headers, status: init.status ?? 200 });
}

export function buildProblemDetails(
  code: ApiErrorCode,
  detail: string,
  status: number,
  init: ApiResponseInit = {},
): ProblemDetails {
  const slug =
    code === "activation_required" || code === "subscription_required"
      ? code.replace("_", "-")
      : code;
  const docsUrl = `${docsBaseUrl}#${slug}`;
  const body: ProblemDetails = {
    detail,
    docs_url: docsUrl,
    instance: init.instance ?? "urn:bisibility:api:v1:error",
    status,
    title: errorTitles[code],
    type: `https://bisibility.com/problems/${slug}`,
  };
  if (code.startsWith("schedule_") || code.startsWith("data_sync_")) body.code = code;
  if (
    code === "activation_required" ||
    code === "plan_limit_reached" ||
    code === "platform_property"
  )
    body.code = code;
  if (code === "subscription_required") {
    body.code = code;
    body.subscriptionRequired = true;
  }
  if (init.details !== undefined) {
    body.errors = init.details;
  }
  if (init.problemDetails !== undefined) {
    body.details = init.problemDetails;
  }

  return body;
}

export function errorResponse(
  code: ApiErrorCode,
  detail: string,
  status: number,
  init: ApiResponseInit = {},
) {
  const body = buildProblemDetails(code, detail, status, init);
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/problem+json");

  return jsonResponse(body, { headers, status });
}

export function methodNotAllowed(methods: readonly string[], init: ApiResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Allow", methods.join(", "));

  return errorResponse("method_not_allowed", "Method not allowed.", 405, { headers });
}

export function routeNotFound(init: ApiResponseInit = {}) {
  return errorResponse("not_found", "Route not found.", 404, init);
}
