import type { AiSearchAlertPage } from "./ai-search-evidence";
import type { AiSearchMetric } from "./ai-search-rule-params";

export function aiSearchPageValueArgs(
  metric: AiSearchMetric,
  { earlier, later }: AiSearchAlertPage,
  format: (value: number, options?: Intl.NumberFormatOptions) => string,
) {
  const options =
    metric === "ctr" ? ({ style: "percent", maximumFractionDigits: 2 } as const) : undefined;
  return { metric, before: format(earlier, options), after: format(later, options) };
}
