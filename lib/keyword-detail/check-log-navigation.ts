import type { keywordHistoryWindows } from "@/lib/rank-reports/history-calendar";
import { z } from "zod";

export const CHECK_LOG_AT_PARAM = "checkLogAt";
export const CHECK_HISTORY_ANCHOR = "check-history";

const checkLogTimestamp = z.iso.datetime({ offset: true });

/** Select the shortest registered calendar window containing the supplied instant. */
export function checkLogWindowAt(
  value: unknown,
  windows: ReturnType<typeof keywordHistoryWindows>,
) {
  const timestamp = checkLogTimestamp.safeParse(value);
  if (!timestamp.success) return undefined;
  const at = Date.parse(timestamp.data);
  return windows.find(({ window }) => Date.parse(window.from) <= at && at <= Date.parse(window.to));
}
