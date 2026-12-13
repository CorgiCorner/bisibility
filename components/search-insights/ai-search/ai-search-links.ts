import type { SearchInsightsAiSearchType } from "@/lib/search-insights/constants";
import type { AiSearchPeriodDays } from "@/lib/search-insights/queries/ai-search-model";

/** The AI Search tab link with one control changed and everything else in the query kept. */
export function aiSearchHref(
  base: string,
  query: string,
  change: {
    activeProperty?: boolean;
    period?: `${AiSearchPeriodDays}`;
    surface?: SearchInsightsAiSearchType;
  },
) {
  const params = new URLSearchParams(query);
  params.set("tab", "ai-search");
  params.delete("comparison");
  if (change.activeProperty) params.delete("property");
  if (change.period) params.set("period", String(change.period));
  if (change.surface) {
    if (change.surface === "web") params.delete("surface");
    else params.set("surface", change.surface);
  }
  return `${base}?${params}`;
}
