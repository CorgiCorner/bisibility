import {
  AI_SEARCH_ALERT_PREVIEW_PAGES,
  type AiSearchAlertEvidence,
  aiSearchPagePreview,
} from "./ai-search-evidence";
import type { KeyedAlertDeliveryPayload } from "./alert-delivery-payload";
import { AI_SEARCH_METRIC_CHANGE } from "./schema";

type DateWindowData = { end: string; start: string };

/** Neutral identity shared by every non-keyword webhook event. */
export type KeyedAlertWebhookSubject = {
  key: string;
  kind: string;
  occurrence: string;
  scope: string;
};

export type AiSearchMetricChangeWebhookEvidence = {
  condition: typeof AI_SEARCH_METRIC_CHANGE;
  current: DateWindowData;
  matching_page_count: number;
  direction: AiSearchAlertEvidence["direction"];
  metric: AiSearchAlertEvidence["metric"];
  pages: { earlier: number; later: number; page: string }[];
  threshold_pct: number;
  window_days: number;
  previous: DateWindowData;
  version: number;
};

export type KeyedAlertWebhookEvidence = AiSearchMetricChangeWebhookEvidence;

export function keyedAlertWebhookSubject({
  subject,
}: KeyedAlertDeliveryPayload): KeyedAlertWebhookSubject {
  return {
    key: subject.key,
    kind: subject.kind,
    occurrence: subject.occurrence,
    scope: subject.scope,
  };
}

// Evidence keeps its condition and version so receivers can refuse a shape they do not know.
export function keyedAlertWebhookEvidence(
  payload: KeyedAlertDeliveryPayload,
): KeyedAlertWebhookEvidence {
  switch (payload.conditionType) {
    case AI_SEARCH_METRIC_CHANGE: {
      const {
        condition,
        current,
        direction,
        metric,
        pages,
        previous,
        thresholdPct,
        version,
        windowDays,
      } = payload.evidence;
      return {
        condition,
        current,
        matching_page_count: payload.evidence.matchingItemCount,
        direction,
        metric,
        pages: pages.slice(0, AI_SEARCH_ALERT_PREVIEW_PAGES).map(({ earlier, later, page }) => ({
          earlier,
          later,
          page: aiSearchPagePreview(page),
        })),
        previous,
        threshold_pct: thresholdPct,
        version,
        window_days: windowDays,
      };
    }
  }
}
