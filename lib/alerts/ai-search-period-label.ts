import { type DateWindow, dateFromKey } from "@/lib/search-insights/dates";
import type { useFormatter } from "next-intl";

export function formatAiSearchAlertPeriod(
  format: Pick<ReturnType<typeof useFormatter>, "dateTimeRange">,
  period: DateWindow,
) {
  return format.dateTimeRange(dateFromKey(period.start), dateFromKey(period.end), {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}
