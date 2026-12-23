import "server-only";

import { computeNextCheckAt } from "@/lib/rank-check/schedule";
import { schedulerDriver } from "@/lib/scheduler/driver";

const on = new Set(["1", "on", "true", "yes"]);

/** Whether a worker runs scheduled work for this deployment at all. */
export function workerAvailable() {
  try {
    return schedulerDriver() !== "none";
  } catch {
    return false;
  }
}

export function envSwitch(value: string | undefined) {
  return on.has(value?.trim().toLowerCase() ?? "");
}

/** Next UTC run of an instance-wide daily sync; null when it is off or its cron is invalid. */
export function nextMaintenanceRun(cron: string, enabled: boolean, now: Date) {
  if (!enabled || !workerAvailable()) return null;
  try {
    return computeNextCheckAt(
      { cronExpression: cron, frequency: "custom_cron", jitterMinutes: 0, timezone: "UTC" },
      now,
    );
  } catch {
    return null;
  }
}
