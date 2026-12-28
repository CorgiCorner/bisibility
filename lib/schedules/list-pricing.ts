import { trackingRunBoundCents } from "@/lib/ai-tracking/admission/pricing";
import type { TrackingScheduleListItem } from "@/lib/ai-tracking/projections/schedule-list";
import { scheduledRunsPerMonth } from "@/lib/cost-estimate/project-estimate";
import type { RankCheckFrequency } from "@/lib/settings/options";
import type { ScheduleCadence } from "./types";

export function monthlyScheduleCost(perRunCents: number | null, cadence: ScheduleCadence) {
  const runs = scheduledRunsPerMonth(
    cadence.frequency as RankCheckFrequency,
    cadence.cron_expression,
  );
  return perRunCents === null || runs === null ? null : Number((perRunCents * runs).toFixed(6));
}

/** Takes the text of each active prompt, because search operators change its price. */
export function aiScheduleCost(
  schedule: TrackingScheduleListItem,
  activePrompts: readonly string[],
  now: Date,
) {
  if (activePrompts.length === 0) return 0;
  if (!schedule.configurations.length) return null;
  try {
    const perRun = trackingRunBoundCents(schedule.configurations, activePrompts, now.getTime());
    return monthlyScheduleCost(perRun, {
      frequency: "custom_cron",
      cron_expression: schedule.cron,
      timezone: schedule.timezone,
    });
  } catch {
    return null;
  }
}
