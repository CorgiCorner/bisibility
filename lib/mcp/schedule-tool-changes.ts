import "server-only";
import { scheduleInputSchema } from "@/lib/ai-tracking/schema";
import { internalScheduleId } from "@/lib/api/schedule-public-id";
import { requireSchedulePublicId } from "@/lib/api/schedules-input";
import { prisma } from "@/lib/db/prisma";
import { ScheduleMutationError, scheduleNotFound } from "@/lib/schedules/errors";
import { scheduleMessage } from "@/lib/schedules/messages";
import type { ScheduleStateCommand } from "@/lib/schedules/mutations";
import type { ScheduleChange } from "@/lib/schedules/preview";
import { getSchedule } from "@/lib/schedules/service";
import { rankMembershipChange } from "@/lib/schedules/web-change";
import { createCheckScheduleSchema, updateCheckScheduleSchema } from "@/lib/schemas/check-schedule";
import { z } from "zod";
import type { ScheduleToolContext } from "./schedule-tool-auth";
import {
  aiScheduleFields,
  createInput,
  invalidScheduleInput,
  rankScheduleFields,
  updateInput,
} from "./schedule-tool-input";
import { keywordMembership, prepareScheduledKeywords } from "./schedule-tool-keywords";
import { requireDataSyncStatePermission } from "./schedule-tool-sync-permission";
import type { JsonObject } from "./types";

export async function requireSchedule(context: ScheduleToolContext, publicId: string) {
  const id = internalScheduleId(context.project.publicId, requireSchedulePublicId(publicId));
  if (!id) throw scheduleNotFound();
  const schedule = await getSchedule(context.project.id, id);
  if (!schedule) throw scheduleNotFound();
  return schedule;
}

async function currentMonitorVersion(context: ScheduleToolContext, publicId: string) {
  const monitor = await prisma.localMonitor.findFirst({
    where: { projectId: context.project.id, publicId },
    select: { version: true },
  });
  if (!monitor) throw scheduleNotFound();
  return monitor.version;
}

function createChange(context: ScheduleToolContext, input: JsonObject): ScheduleChange {
  const fields = createInput.parse(input);
  if (fields.kind !== "ai" && fields.kind !== "rank")
    throw new ScheduleMutationError(
      "schedule_create_unsupported",
      scheduleMessage("createUnsupported"),
    );
  if (fields.expected_version !== undefined || fields.state === "archived")
    throw invalidScheduleInput();
  if (fields.kind === "ai") {
    const data = {
      ...scheduleInputSchema.parse(aiScheduleFields(context, fields)),
      consent: fields.settings?.consent,
    };
    context.requirePermission("update", "project");
    return {
      op: "create",
      body: { kind: "ai", input: data },
    };
  }
  if (fields.state === "paused") throw invalidScheduleInput();
  context.requirePermission("update", "check_schedule");
  return {
    op: "create",
    body: {
      kind: "rank",
      input: createCheckScheduleSchema.parse({
        ...rankScheduleFields(fields),
        projectId: context.project.publicId,
      }),
    },
  };
}

async function updateChange(
  context: ScheduleToolContext,
  input: JsonObject,
): Promise<ScheduleChange> {
  const fields = updateInput.parse(input);
  const { state, expected_version, name, cadence, settings } = fields;
  const content = name !== undefined || cadence !== undefined || settings !== undefined;
  const schedule = await requireSchedule(context, fields.schedule_id);
  const id = schedule.id;
  const projectPublicId = context.project.publicId;
  if ((!state && !content) || (state === "archived" && content)) throw invalidScheduleInput();

  if (schedule.kind === "data_sync") {
    requireDataSyncStatePermission(context.requirePermission, schedule.sync_kind);
    if (content || !state || state === "archived" || expected_version !== undefined)
      throw new ScheduleMutationError("data_sync_state_only", scheduleMessage("mcpStateOnly"));
    return {
      op: "state",
      id,
      state,
      // Programmatic like REST: the spend of a resumed sync is reviewed, and keys audit as no user.
      command: {
        kind: "data_sync",
        projectPublicId,
        syncKind: schedule.sync_kind,
        publicWrite: true,
        ...(context.origin.credentialKind === "project_key" ? { auditActorId: null } : {}),
      },
    };
  }
  if (schedule.kind === "local_monitor") {
    context.requirePermission("update", "local_measurement_run");
    if (content || !state || state === "active")
      throw new ScheduleMutationError(
        "schedule_command_required",
        scheduleMessage("mcpLocalState"),
      );
    // Like the public API, an omitted version means the current one; a supplied one stays a guard.
    const version = expected_version ?? (await currentMonitorVersion(context, id));
    return {
      op: "state",
      id,
      state,
      command: {
        kind: "local_monitor",
        projectPublicId,
        ...(schedule.state === "archived" && state === "paused" ? { restore: true } : {}),
        local: {
          expectedVersion: version,
          idempotencyKey: `mcp-schedule:${id}:${version}:${state}`,
          monitorId: id,
          projectId: projectPublicId,
        },
      },
    };
  }
  if (expected_version !== undefined) throw invalidScheduleInput();
  const restore = schedule.state === "archived" && state === "paused";
  if (content && (restore || schedule.state === "archived")) throw invalidScheduleInput();
  const command: ScheduleStateCommand =
    schedule.kind === "rank"
      ? { kind: "rank", projectPublicId, ...(restore ? { restore: true } : {}) }
      : { kind: "ai", ...(restore ? { restore: true } : {}) };
  if (schedule.kind === "rank") {
    context.requirePermission(
      state === "archived" || restore ? "manage" : "update",
      "check_schedule",
    );
    if (state && !content) return { op: "state", id, state, command };
    return {
      op: "update",
      id,
      body: {
        kind: "rank",
        input: updateCheckScheduleSchema.parse({
          ...rankScheduleFields(fields),
          enabled: state === undefined ? undefined : state === "active",
          projectId: projectPublicId,
          scheduleId: id,
        }),
      },
    };
  }
  context.requirePermission("update", "project");
  if (state && !content && state !== "active") return { op: "state", id, state, command };
  const data = {
    ...scheduleInputSchema
      .partial()
      .parse(aiScheduleFields(context, fields, schedule.state === "active")),
    consent: fields.settings?.consent,
  };
  return { op: "update", id, body: { kind: "ai", input: data } };
}

const previewInput = z
  .object({
    operation: z.enum([
      "create_schedule",
      "update_schedule",
      "set_keyword_schedule",
      "add_keywords",
    ]),
    arguments: z.record(z.string(), z.unknown()),
  })
  .strict();

export async function scheduleToolChange(
  context: ScheduleToolContext,
  operation: string,
  input: JsonObject,
): Promise<ScheduleChange> {
  if (operation === "preview_schedule_change") {
    const preview = previewInput.parse(input);
    return scheduleToolChange(context, preview.operation, preview.arguments);
  }
  if (operation === "create_schedule") return createChange(context, input);
  if (operation === "update_schedule") return updateChange(context, input);
  if (operation === "add_keywords") {
    context.requirePermission("create", "keyword");
    return (await prepareScheduledKeywords(context, input)).change;
  }
  context.requirePermission("update", "check_schedule");
  const { keywordIds, scheduleId } = await keywordMembership(context, input);
  if (scheduleId) {
    const schedule = await requireSchedule(context, scheduleId);
    if (schedule.state === "archived") throw scheduleNotFound();
    return rankMembershipChange(context.project.publicId, scheduleId, keywordIds);
  }
  return { op: "keywords", keywordIds, scheduleId };
}
