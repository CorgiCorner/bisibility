import { fileURLToPath } from "node:url";
import { Worker, type WorkerOptions } from "@temporalio/worker";
import { siteAuditTaskQueue } from "./deployment-config";
import { fencedDigestTaskQueue } from "./digest-fencing";
import * as fencedDigestActivities from "./fenced-digest-activities";
import * as siteAuditActivities from "./site-audit-activities";
import { maxConcurrentActivities } from "./worker-config";

export function temporalWorkerQueues(main: string, delivery: string) {
  const queues = [main, delivery, fencedDigestTaskQueue(delivery), siteAuditTaskQueue(main)];
  if (new Set(queues).size !== queues.length)
    throw new Error("Temporal worker queues must be distinct.");
  return queues;
}

export async function createAlertDeliveryWorkers(
  options: { mainTaskQueue: string } & Pick<
    WorkerOptions,
    "activities" | "connection" | "identity" | "namespace" | "taskQueue"
  >,
) {
  const { mainTaskQueue, ...workerOptions } = options;
  const [, , fencedQueue, auditQueue] = temporalWorkerQueues(mainTaskQueue, options.taskQueue);
  const shared = {
    ...workerOptions,
    maxConcurrentActivityTaskExecutions: maxConcurrentActivities(),
    workflowsPath: fileURLToPath(new URL("./workflows.ts", import.meta.url)),
  };
  const worker = await Worker.create({ ...shared, taskQueue: mainTaskQueue });
  const deliveryWorker = await Worker.create(shared);
  const fencedDigestWorker = await Worker.create({
    ...shared,
    activities: fencedDigestActivities,
    taskQueue: fencedQueue,
  });
  const auditWorker = await Worker.create({
    ...shared,
    activities: siteAuditActivities,
    workflowsPath: fileURLToPath(new URL("./site-audit-workflows.ts", import.meta.url)),
    taskQueue: auditQueue,
  });
  return { worker, deliveryWorker, additionalWorkers: [fencedDigestWorker, auditWorker] };
}
