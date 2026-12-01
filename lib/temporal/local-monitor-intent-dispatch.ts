import "server-only";
import { WorkflowExecutionAlreadyStartedError } from "@temporalio/client";
import { WorkflowIdReusePolicy } from "@temporalio/common";
import { prisma } from "../db/prisma";
import { lockDispatchableMonitorJob } from "../local-monitor-worker/claim";
import { activationRefusalOf } from "../operations/access-error";
import { assertRequestAccess } from "../operations/access-extension";
import { redactOpsText } from "../ops/redact-text";
import { TEMPORAL_TASK_QUEUE } from "./deployment-config";
import { getSchedulerTemporalClient } from "./scheduler-client";
export async function dispatchLocalMonitorIntents(
  options: { start?: (id: string) => Promise<unknown> } = {},
) {
  const jobs = await prisma.$queryRaw<
    Array<{ id: string; projectId: string }>
  >`SELECT id,"projectId" FROM local_monitor_launch_intents WHERE state IN ('queued','running') AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt"<=NOW()) ORDER BY "createdAt",id LIMIT 25`;
  const start =
    options.start ??
    (async (id: string) =>
      (await getSchedulerTemporalClient()).workflow.start("localMonitorRunWorkflow", {
        workflowId: `local-monitor:${id}`,
        taskQueue: TEMPORAL_TASK_QUEUE,
        args: [{ id }],
        workflowIdReusePolicy: WorkflowIdReusePolicy.ALLOW_DUPLICATE_FAILED_ONLY,
      }));
  let started = 0;
  for (const job of jobs)
    try {
      if (!(await isDispatchable(job))) continue;
      await start(job.id);
      started += 1;
    } catch (error) {
      if (!(error instanceof WorkflowExecutionAlreadyStartedError)) throw error;
    }
  return { started };
}

/**
 * A failing check stays confined to its row. The row is then started as before the gate
 * existed: the workflow claim repeats the same check, so a Free account still cannot send,
 * and any other failure fails only that row's workflow instead of the whole tick.
 */
async function isDispatchable(job: { id: string; projectId: string }) {
  try {
    // An account that may send starts exactly as before the gate. A refused one takes the
    // intent lock and waits under a lease, so it restarts once the account is paid.
    if (!(await activationRefusalOf(assertRequestAccess(job.projectId)))) return true;
    return Boolean(
      await prisma.$transaction((tx) => lockDispatchableMonitorJob(tx, job.id, undefined, "defer")),
    );
  } catch (error) {
    console.error("[local-monitor] dispatch check failed", {
      id: job.id,
      error: redactOpsText(error),
    });
    return true;
  }
}
