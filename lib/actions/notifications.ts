"use server";
import { recordAppAction } from "@/lib/activity/app-mutation";
import type { DateFormat } from "@/lib/dates/format";
import { prisma } from "@/lib/db/prisma";
import { parsePublicId } from "@/lib/db/public-id";
import { ALL_PROJECTS_NOTIFICATION_SCOPE, notificationFeedWhere } from "@/lib/notifications/scope";
import { getNotificationBellData } from "@/lib/queries/notifications";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionActor, parseActionInput, requireProjectScope } from "./_shared";

const markNotificationReadSchema = z.object({
  notificationId: z.string().min(1),
});

const markAllNotificationsReadSchema = z.object({}).strict();
const projectIdSchema = z.string().trim().min(1).max(160);

function revalidateNotificationViews() {
  revalidatePath("/app", "layout");
}

export async function refreshNotificationFeed(
  projectId: string,
  dateFormat?: DateFormat,
  openIncidents = false,
) {
  const parsedProjectId = projectIdSchema.parse(projectId);
  const openOnly = z.boolean().parse(openIncidents);
  if (!dateFormat && !openOnly) return getNotificationBellData(parsedProjectId);
  return getNotificationBellData(parsedProjectId, {
    dateFormat,
    openIncidents: openOnly,
  });
}

export async function markNotificationRead(input: unknown) {
  const { notificationId } = parseActionInput(markNotificationReadSchema, input);
  if (parsePublicId(notificationId)?.prefix !== "ntf") {
    return { updated: 0 };
  }
  const actor = await getActionActor();
  const result = await prisma.notification.updateMany({
    data: { readAt: new Date() },
    where: {
      publicId: notificationId,
      readAt: null,
      withdrawnAt: null,
      userId: actor.id,
    },
  });

  if (result.count > 0) recordAppAction(actor);
  revalidateNotificationViews();

  return { updated: result.count };
}

export async function markAllNotificationsRead(projectId: string, input?: unknown) {
  parseActionInput(markAllNotificationsReadSchema, input ?? {});
  const actor = await getActionActor();
  const parsedProjectId = projectIdSchema.parse(projectId);
  const scopeId =
    parsedProjectId === ALL_PROJECTS_NOTIFICATION_SCOPE
      ? ALL_PROJECTS_NOTIFICATION_SCOPE
      : (await requireProjectScope(actor, "read", parsedProjectId, { type: "project" })).id;
  const result = await prisma.notification.updateMany({
    data: { readAt: new Date() },
    where: notificationFeedWhere(actor.id, scopeId, "unread"),
  });

  if (result.count > 0) recordAppAction(actor);
  revalidateNotificationViews();

  return { updated: result.count };
}
