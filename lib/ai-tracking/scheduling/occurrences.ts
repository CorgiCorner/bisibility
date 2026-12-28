import { CronExpressionParser } from "cron-parser";

export function nextTrackingOccurrence(cron: string, timezone: string, after: Date) {
  new Intl.DateTimeFormat("en", { timeZone: timezone });
  return CronExpressionParser.parse(cron, { tz: timezone, currentDate: after }).next().toDate();
}
/** An hour that a clock change skips moves its occurrence, which shows only from before the change. */
export function isTrackingOccurrence(cron: string, timezone: string, at: Date) {
  return [1, 3600_001].some(
    (before) =>
      nextTrackingOccurrence(cron, timezone, new Date(at.getTime() - before)).getTime() ===
      at.getTime(),
  );
}
export function trackingOccurrenceKey(scheduleId: string, plannedAt: Date) {
  return `tracking-schedule:${scheduleId}:${plannedAt.toISOString()}`;
}
