import { aiSearchSurface } from "@/lib/search-insights/queries/ai-search-model";

function viewQuery(
  searchParams: Pick<URLSearchParams, "get">,
  property = searchParams.get("property"),
) {
  const view = new URLSearchParams();
  if (property) view.set("property", property);
  const period = searchParams.get("period");
  if (period) view.set("period", period);
  if (searchParams.get("tab") === "ai-search") {
    view.set("tab", "ai-search");
    const surface = aiSearchSurface(searchParams.get("surface") ?? undefined);
    if (surface !== "web") view.set("surface", surface);
  } else {
    const comparison = searchParams.get("comparison");
    if (comparison) view.set("comparison", comparison);
  }
  return view;
}

export function searchInsightsCurrentReturnPath(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
) {
  const query = viewQuery(searchParams);
  return query.size ? `${pathname}?${query}` : pathname;
}

const GA4_SELECTION_PARAMS = ["google", "connect", "provider"] as const;

export function searchInsightsPropertyViewPath(
  pathname: string,
  searchParams: Pick<URLSearchParams, "get">,
  property: string,
  preserveGa4OauthSelection: boolean,
) {
  const view = viewQuery(searchParams, property);
  if (preserveGa4OauthSelection) {
    for (const key of GA4_SELECTION_PARAMS) {
      const value = searchParams.get(key);
      if (value) view.set(key, value);
    }
  }
  return `${pathname}?${view}`;
}
