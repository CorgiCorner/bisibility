import "server-only";

import { ensureSingletonSchedule } from "./bootstrap";

export const PROJECT_OVERVIEW_REFRESH_SCHEDULE_ID = "project-overview-refresh-hourly";
export const PROJECT_OVERVIEW_REFRESH_WORKFLOW_TYPE = "refreshProjectOverviewsWorkflow";

export function ensureProjectOverviewRefreshSchedule() {
  return ensureSingletonSchedule({
    enabled: true,
    scheduleId: PROJECT_OVERVIEW_REFRESH_SCHEDULE_ID,
    workflowType: PROJECT_OVERVIEW_REFRESH_WORKFLOW_TYPE,
    spec: { intervals: [{ every: "1 hour" }] },
    memo: { kind: "project-overview-refresh" },
    note: "Scheduled domain overview, backlinks, and site audit refreshes for project cards",
  });
}
