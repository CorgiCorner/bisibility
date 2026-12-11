import { continueAsNew, proxyActivities } from "@temporalio/workflow";
import type { refreshProjectOverviewBatchActivity } from "./project-overview-refresh-activity";

const activities = proxyActivities<{
  refreshProjectOverviewBatchActivity: typeof refreshProjectOverviewBatchActivity;
}>({
  startToCloseTimeout: "10 minutes",
  retry: { maximumAttempts: 3 },
});

export async function refreshProjectOverviewsWorkflow(cursor: string | null = null): Promise<void> {
  const next = await activities.refreshProjectOverviewBatchActivity(cursor);
  if (next) await continueAsNew<typeof refreshProjectOverviewsWorkflow>(next);
}
