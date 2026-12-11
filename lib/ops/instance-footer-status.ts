import { redisConfigured } from "@/lib/redis/redis";
import type { WorkerLiveness } from "./liveness";

export type FooterSchemaStatus = "drift" | "ok" | "unknown";
/**
 * "unknown" is a calm manual mode: this instance keeps no worker heartbeat (no Redis) or no worker
 * has ever written one. "unreadable" means Redis is configured but this request could not read the
 * heartbeat, which says nothing about the worker, so it must not be presented as manual mode.
 */
export type FooterWorkerStatus = "ok" | "stale" | "unknown" | "unreadable";

export function instanceFooterStatus(
  liveness: WorkerLiveness,
  hasRedis: boolean = redisConfigured(),
): { schemaStatus: FooterSchemaStatus; workerStatus: FooterWorkerStatus } {
  const schemaStatus =
    liveness.schemaComparison === "ok" || liveness.schemaComparison === "unknown"
      ? liveness.schemaComparison
      : "drift";
  if (liveness.status !== "unknown") return { schemaStatus, workerStatus: liveness.status };
  const manual = !hasRedis || liveness.heartbeatState === "absent";
  return { schemaStatus, workerStatus: manual ? "unknown" : "unreadable" };
}
