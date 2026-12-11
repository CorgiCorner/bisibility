import type { Prisma } from "@/lib/generated/prisma/client";

export type NotificationReadState = "all" | "read" | "unread";
export const ALL_PROJECTS_NOTIFICATION_SCOPE = "all" as const;
export type NotificationProjectScope = string | typeof ALL_PROJECTS_NOTIFICATION_SCOPE | null;

export function notificationFeedWhere(
  userId: string,
  activeProjectId: NotificationProjectScope,
  readState: NotificationReadState = "all",
): Prisma.NotificationWhereInput {
  let projectScope: Prisma.NotificationWhereInput;
  if (activeProjectId === ALL_PROJECTS_NOTIFICATION_SCOPE) {
    projectScope = {
      OR: [
        { projectId: null },
        { project: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] } },
      ],
    };
  } else if (activeProjectId) {
    projectScope = { OR: [{ projectId: null }, { projectId: activeProjectId }] };
  } else {
    projectScope = { projectId: null };
  }
  let readScope: Prisma.NotificationWhereInput = {};
  if (readState === "unread") readScope = { readAt: null };
  else if (readState === "read") readScope = { readAt: { not: null } };

  return {
    ...projectScope,
    ...readScope,
    userId,
    withdrawnAt: null,
    legacyProjectQuarantinedAt: null,
  };
}
