import "server-only";
import { WorkflowExecutionAlreadyStartedError, WorkflowIdReusePolicy } from "@temporalio/client";
import type { AppRunClaim } from "../assistant/app-run-worker";
import { TEMPORAL_TASK_QUEUE } from "./deployment-config";
import { getSchedulerTemporalClient } from "./scheduler-client";

export async function startAssistantAppWorkflow(input: AppRunClaim) {
  try {
    await (await getSchedulerTemporalClient()).workflow.start("assistantAppRunWorkflow", {
      args: [input],
      taskQueue: TEMPORAL_TASK_QUEUE,
      workflowId: `assistant-app:${input.runId}:${input.phase}`,
      workflowIdReusePolicy: WorkflowIdReusePolicy.ALLOW_DUPLICATE_FAILED_ONLY,
    });
  } catch (error) {
    if (!(error instanceof WorkflowExecutionAlreadyStartedError)) throw error;
  }
}
