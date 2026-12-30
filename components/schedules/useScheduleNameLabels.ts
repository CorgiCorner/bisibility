"use client";

import { weekdays } from "@/lib/rank-check/schedule-calendar";
import type { ScheduleNameLabels } from "@/lib/schedules/suggested-name";
import { useFormatter, useTranslations } from "next-intl";

/** Builds the generated-schedule-name copy from the shared catalog in the viewer's locale. */
export function useScheduleNameLabels(monthDay?: (day: number) => string): ScheduleNameLabels {
  const t = useTranslations("shared.scheduleName");
  const format = useFormatter();
  return {
    custom: (expression) => t("custom", { expression }),
    daily: (time) => t("daily", { time }),
    monthly: (day, time) =>
      t("monthly", { day: monthDay?.(Number.parseInt(day, 10)) ?? day, time }),
    noFixedTime: t("noFixedTime"),
    weekly: (weekday, time) => {
      // The form stores canonical weekday names. 1 January 2024 was a Monday.
      const index = (weekdays as readonly string[]).indexOf(weekday);
      const label =
        index < 0
          ? weekday
          : format.dateTime(Date.UTC(2024, 0, index + 1), {
              weekday: "short",
              timeZone: "UTC",
            });
      return t("weekly", { time, weekday: label });
    },
  };
}
