import { proxyActivities } from "@temporalio/workflow";
import type { executeAssistantAppRunActivity } from "./assistant-app-activities";

const { executeAssistantAppRunActivity: execute } = proxyActivities<{
  executeAssistantAppRunActivity: typeof executeAssistantAppRunActivity;
}>({
  // A question stops after 120 seconds; an approved tool may run before it.
  startToCloseTimeout: "15 minutes",
  // The stored claim, not this policy, decides who answers. One retry covers a lost start.
  retry: { initialInterval: "2 seconds", maximumAttempts: 2 },
});

export async function assistantAppRunWorkflow(input: {
  phase: number;
  runId: string;
}): Promise<void> {
  await execute(input);
}
