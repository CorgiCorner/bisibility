import "@/lib/deployment/runtime-env.generated";

import { NotificationBellClient } from "@/components/shell/NotificationBellClient";
import {
  markAllNotificationsRead,
  markNotificationRead,
  refreshNotificationFeed,
} from "@/lib/actions/notifications";
import { getResolvedDateFormat } from "@/lib/dates/request";
import { ALL_PROJECTS_NOTIFICATION_SCOPE } from "@/lib/notifications/scope";
import { getNotificationBellData, type NotificationFeed } from "@/lib/queries/notifications";

export type NotificationBellProps = {
  allProjects?: boolean;
  defaultOpen?: boolean;
  feed?: NotificationFeed;
  projectId: string;
  projectRef: string;
};

export async function NotificationBell({
  allProjects = false,
  defaultOpen = false,
  feed,
  projectId,
  projectRef,
}: Readonly<NotificationBellProps>) {
  const { resolved: dateFormat } = await getResolvedDateFormat();
  const scopeId = allProjects ? ALL_PROJECTS_NOTIFICATION_SCOPE : projectId;
  const data = feed ?? (await getNotificationBellData(scopeId, { dateFormat }));

  return (
    <NotificationBellClient
      defaultOpen={defaultOpen}
      feed={data}
      markAllNotificationsRead={markAllNotificationsRead.bind(null, scopeId)}
      markNotificationRead={markNotificationRead}
      projectRef={projectRef}
      refreshNotificationFeed={refreshNotificationFeed.bind(null, scopeId, dateFormat)}
      showProjectName={allProjects}
      transport={
        allProjects || process.env.NOTIFICATION_TRANSPORT === "polling" ? "polling" : "stream"
      }
    />
  );
}
