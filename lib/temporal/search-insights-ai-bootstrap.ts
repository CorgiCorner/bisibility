import "server-only";

import {
  type BootstrapScheduleClient,
  calendarSpec,
  type EnsureScheduleResult,
  ensureSingletonSchedule,
} from "./bootstrap";
import { isScheduledMaintenanceEnabled } from "./maintenance-schedule-bootstrap";

export const SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID = "maintenance-search-insights-ai-sync";
export const SEARCH_INSIGHTS_AI_SYNC_WORKFLOW_TYPE = "searchInsightsAiSyncWorkflow";

// Runs 25 minutes after the core Search Console sync to stagger requests against the shared quota.
const DEFAULT_SEARCH_INSIGHTS_AI_SYNC = { hour: 13, minute: 5 };

export function ensureSearchInsightsAiSyncSchedule(
  client?: BootstrapScheduleClient,
): Promise<EnsureScheduleResult> {
  return ensureSingletonSchedule(
    {
      enabled: isScheduledMaintenanceEnabled(),
      memo: { kind: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID },
      note: "Daily search insights generative AI sync",
      scheduleId: SEARCH_INSIGHTS_AI_SYNC_SCHEDULE_ID,
      spec: calendarSpec(DEFAULT_SEARCH_INSIGHTS_AI_SYNC, undefined),
      workflowType: SEARCH_INSIGHTS_AI_SYNC_WORKFLOW_TYPE,
    },
    client,
  );
}
