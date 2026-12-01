import "server-only";
import { auditTrackingCatalog } from "@/lib/api/ai-tracking-audit";
import { ApiAuthError } from "@/lib/api/auth";
import { errorFromUnknown } from "@/lib/api/error-mapper";
import { ApiConflictError, ApiForbiddenError } from "@/lib/api/errors";
import { withIdempotency } from "@/lib/api/idempotency";
import { paginateItems } from "@/lib/api/pagination";
import { listResponse, resourceResponse } from "@/lib/api/responses";
import { dataSyncPublicId } from "@/lib/api/schedule-public-id";
import { scheduleResource } from "@/lib/api/schedule-resource";
import { scheduleListQuerySchema } from "@/lib/api/schedules-input";
import { awaitWithSignal } from "@/lib/async/abort";
import { withProjectKeyAudit } from "@/lib/auth/audit";
import { LocalMonitorConflictError } from "@/lib/local-monitor-store/model";
import { requestFailureContext } from "@/lib/observability/request-failure";
import {
  ScheduleMutationError,
  ScheduleReviewRequiredError,
  ScheduleReviewStaleError,
} from "@/lib/schedules/errors";
import { setKeywordScheduleManual } from "@/lib/schedules/keyword-membership";
import { scheduleMessage } from "@/lib/schedules/messages";
import { createSchedule, setScheduleState, updateSchedule } from "@/lib/schedules/mutations";
import { previewScheduleChange, type ScheduleChange } from "@/lib/schedules/preview";
import type { ScheduleWriteOptions } from "@/lib/schedules/review-commit";
import { listSchedules } from "@/lib/schedules/service";
import { z } from "zod";
import {
  authorizeScheduleTool,
  type ScheduleToolAuthorization,
  type ScheduleToolContext,
} from "./schedule-tool-auth";
import { requireSchedule, scheduleToolChange } from "./schedule-tool-changes";
import { invalidScheduleInput, reviewInput } from "./schedule-tool-input";
import { addScheduledKeywords } from "./schedule-tool-keywords";
import { scheduleToolScope } from "./schedule-tool-scope";
import type { JsonObject } from "./types";

async function list(context: ScheduleToolContext, input: JsonObject) {
  const query = scheduleListQuerySchema.strict().parse(input);
  const schedules = (
    await listSchedules(context.project.id, {
      status: query.state === "archived" ? "archived" : "current",
    })
  )
    .map(scheduleResource)
    .filter(
      (row) =>
        (!query.kind || row.kind === query.kind) && (!query.state || row.state === query.state),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const { page, nextCursor } = paginateItems(schedules, { ...query, limit: query.limit ?? 50 });
  return listResponse(page, nextCursor);
}

async function mutate(
  context: ScheduleToolContext,
  change: ScheduleChange,
  options: ScheduleWriteOptions,
) {
  const { project, actor } = context;
  // As on REST, a write that needs no review is reassessed under the project lock before commit.
  // Clearing membership to manual cadence opens its own locked transaction and lowers spend only.
  const reassessed = { ...options, atomic: true };
  if (change.op === "create") {
    const result = await createSchedule(project.id, actor, change.body, reassessed);
    if (change.body.kind === "ai" && "publicId" in result)
      await auditTrackingCatalog(actor, project, "schedules", "POST", change.body.input, result);
    return resourceResponse(
      scheduleResource(await requireSchedule(context, "publicId" in result ? result.publicId : "")),
      { status: 201 },
    );
  }
  if (change.op === "state") {
    const result = await setScheduleState(
      project.id,
      actor,
      change.id,
      change.state,
      change.command,
      reassessed,
    );
    if (change.command.kind === "local_monitor" && "kind" in result) {
      if (result.kind === "conflict") throw new LocalMonitorConflictError();
      if (result.kind === "forbidden")
        throw new ApiForbiddenError(scheduleMessage("mcpLocalState"));
      if (result.kind === "invalid") throw invalidScheduleInput();
    }
    if (change.command.kind === "ai" && !change.command.restore && !("unchanged" in result))
      await auditTrackingCatalog(
        actor,
        project,
        "schedules",
        change.state === "archived" ? "DELETE" : "PATCH",
        {
          enabled: change.state === "active",
        },
        { publicId: change.id },
      );
    // State changes already use the resolved ID, including the internal data-sync form.
    const schedule = await requireSchedule(context, publicIdForState(context, change));
    return resourceResponse(scheduleResource(schedule));
  }
  if (change.op === "keywords")
    return resourceResponse(
      await setKeywordScheduleManual(project.id, actor, change.keywordIds, options),
    );
  if (change.op !== "update") throw new Error("Unexpected schedule operation.");
  const result = await updateSchedule(project.id, actor, change.id, change.body, reassessed);
  if (change.body.kind === "rank-membership") return resourceResponse(result);
  if (change.body.kind === "ai")
    await auditTrackingCatalog(actor, project, "schedules", "PATCH", change.body.input, {
      publicId: change.id,
    });
  return resourceResponse(scheduleResource(await requireSchedule(context, change.id)));
}

function publicIdForState(
  context: ScheduleToolContext,
  change: Extract<ScheduleChange, { op: "state" }>,
) {
  return change.command.kind === "data_sync"
    ? dataSyncPublicId(context.project.publicId, change.command.syncKind)
    : change.id;
}

async function execute(
  name: string,
  context: ScheduleToolContext,
  input: JsonObject,
  review: unknown,
) {
  if (name === "list_schedules") return list(context, input);
  if (name === "get_schedule") {
    const { schedule_id } = z.object({ schedule_id: z.string() }).strict().parse(input);
    return resourceResponse(scheduleResource(await requireSchedule(context, schedule_id)));
  }
  const submission = reviewInput.parse(review);
  if (name === "add_keywords") {
    const result = await addScheduledKeywords(context, input, submission);
    return resourceResponse(result, { status: result.created ? 201 : 200 });
  }
  const change = await scheduleToolChange(context, name, input);
  if (name === "preview_schedule_change")
    return resourceResponse(
      await previewScheduleChange(context.project.id, context.reviewer, change),
    );
  return mutate(context, change, {
    gate: true,
    review: submission,
    reviewPrincipal: context.reviewer,
  });
}

function scheduleToolFailure(error: unknown, url: URL) {
  if (error instanceof LocalMonitorConflictError)
    return errorFromUnknown(
      new ApiConflictError(scheduleMessage("mcpLocalState")),
      new Headers(),
      url,
    );
  if (error instanceof ScheduleReviewRequiredError || error instanceof ScheduleReviewStaleError) {
    const stale = error instanceof ScheduleReviewStaleError;
    return Response.json(
      {
        code: error.code,
        detail: scheduleMessage(stale ? "mcpReviewStale" : "mcpReviewRequired"),
        ...(stale ? { reason: error.reason } : {}),
      },
      { status: stale ? 409 : 428 },
    );
  }
  if (error instanceof ScheduleMutationError || error instanceof ApiAuthError)
    return Response.json(
      { code: error.code, detail: error.message },
      {
        status:
          error instanceof ApiAuthError ? 401 : error.code === "schedule_not_found" ? 404 : 400,
      },
    );
  return errorFromUnknown(error, new Headers(), url);
}

export async function dispatchScheduleTool(
  name: string,
  input: JsonObject,
  authorization: ScheduleToolAuthorization,
  idempotencyKey?: string,
) {
  const scope = scheduleToolScope(name, input);
  if (!scope) throw new Error(`Unknown MCP schedule tool: ${name}`);
  const { project_id, idempotency_key, review, ...fields } = input;
  const preview = name === "preview_schedule_change";
  const writes = scope === "write" && !preview;
  const url = new URL(`https://mcp.local/tools/${name}`);
  const signal = requestFailureContext()?.signal;
  const headers = new Headers({ "x-bisibility-source": "mcp" });
  if (typeof authorization === "string") headers.set("authorization", `Bearer ${authorization}`);
  let response: Response;
  try {
    const key =
      idempotencyKey ?? z.string().trim().min(1).max(160).optional().parse(idempotency_key);
    if (key && writes) headers.set("idempotency-key", key);
    const method = writes || preview ? "POST" : "GET";
    const request = new Request(url, {
      headers,
      method,
      signal,
      ...(writes ? { body: JSON.stringify(input) } : {}),
    });
    const context = await authorizeScheduleTool(request, project_id, authorization, scope);
    const executeTool = () => execute(name, context, fields, review);
    const { actor, project, reviewer } = context;
    const run = () =>
      "projectKeyId" in reviewer
        ? withProjectKeyAudit(
            { creatorId: actor.id, projectId: project.id, credentialId: reviewer.projectKeyId },
            executeTool,
          )
        : executeTool();
    response = await awaitWithSignal(
      () =>
        writes
          ? withIdempotency(
              {
                apiKeyId: context.credentialId,
                headers: new Headers(),
                method,
                pathname: `${url.pathname}/${context.project.publicId}`,
                req: request,
                fingerprintBody: true,
              },
              run,
            )
          : run(),
      signal,
    );
  } catch (error) {
    signal?.throwIfAborted();
    response = scheduleToolFailure(error, url);
  }
  return { ok: response.ok, payload: await response.json(), status: response.status };
}
