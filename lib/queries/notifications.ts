import "server-only";

import { prisma } from "@/lib/db/prisma";
import { parsePublicId } from "@/lib/db/public-id";
import type { NotificationType, Prisma } from "@/lib/generated/prisma/client";
import {
  countUnreadNotificationsForScope,
  getNotificationFeedForScope,
  listNotificationsForScope,
  type NotificationFeedOptions,
} from "@/lib/notifications/feed";
import {
  ALL_PROJECTS_NOTIFICATION_SCOPE,
  type NotificationProjectScope,
} from "@/lib/notifications/scope";
import { getQueryActor } from "./_auth";

export type NotificationFeedItem = {
  body: string | null;
  createdAt: string;
  href: string;
  id: string;
  meta: string;
  payload: Prisma.JsonValue | null;
  projectId: string | null;
  projectName?: string | null;
  readAt: string | null;
  time: string;
  title: string;
  type: NotificationType;
  version?: number;
  withdrawnAt?: string | null;
};

export type NotificationFeed = {
  items: NotificationFeedItem[];
  unreadCount: number;
};

export type NotificationListOptions = NotificationFeedOptions;

async function resolveNotificationScope(activeProjectId: NotificationProjectScope) {
  const actor = await getQueryActor();
  if (activeProjectId === ALL_PROJECTS_NOTIFICATION_SCOPE) {
    return {
      activeProjectId: ALL_PROJECTS_NOTIFICATION_SCOPE,
      userId: actor.id,
    };
  }
  if (activeProjectId && parsePublicId(activeProjectId)?.prefix !== "prj") {
    throw new Error("Project not found.");
  }
  const project = activeProjectId
    ? await prisma.project.findFirst({
        select: { id: true },
        where: { members: { some: { userId: actor.id } }, publicId: activeProjectId },
      })
    : null;
  if (activeProjectId && !project) throw new Error("Project not found.");
  return {
    activeProjectId: project?.id ?? null,
    userId: actor.id,
  };
}

export async function listCurrentUserNotifications(
  projectId: NotificationProjectScope,
  options: NotificationListOptions = {},
) {
  return listNotificationsForScope(await resolveNotificationScope(projectId), options);
}

export async function getUnreadNotificationCount(projectId: NotificationProjectScope) {
  return countUnreadNotificationsForScope(await resolveNotificationScope(projectId));
}

export async function getNotificationBellData(
  projectId: NotificationProjectScope,
  options: NotificationListOptions = {},
): Promise<NotificationFeed> {
  const scope = await resolveNotificationScope(projectId);
  return getNotificationFeedForScope(scope, options);
}
