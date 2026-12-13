import {
  AI_SEARCH_ALERT_PREVIEW_PAGES,
  type AiSearchAlertPage,
  aiSearchAlertSummary,
} from "./ai-search-evidence";

export function aiSearchAlertPreviewFixture(
  window: Parameters<typeof aiSearchAlertSummary>[0],
  pages: AiSearchAlertPage[],
  params: Parameters<typeof aiSearchAlertSummary>[1],
  count = pages.length,
) {
  return {
    ...aiSearchAlertSummary(window, params, count),
    pages: pages.slice(0, AI_SEARCH_ALERT_PREVIEW_PAGES),
  };
}
