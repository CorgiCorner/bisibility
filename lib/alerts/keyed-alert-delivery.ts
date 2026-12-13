import { escapeHtml } from "@/lib/email/escape-html";
import { type AiSearchDeliveryCopy, defaultAiSearchDeliveryCopy } from "./ai-search-delivery-copy";
import { AI_SEARCH_ALERT_PREVIEW_PAGES, aiSearchPagePreview } from "./ai-search-evidence";
import type {
  KeyedAlertDeliveryPayload,
  TriggeredAlertDeliveryPayload,
} from "./alert-delivery-payload";
import type { KeyedAlertEvent } from "./keyed-alert-event";

// Keep copied evidence bounded for the workflow history and message providers.
export function keyedAlertDeliveryFields(event: KeyedAlertEvent) {
  return {
    action: defaultAiSearchDeliveryCopy.action,
    conditionType: event.conditionType,
    evidence: {
      ...event.evidence,
      pages: event.evidence.pages.slice(0, AI_SEARCH_ALERT_PREVIEW_PAGES).map((page) => ({
        ...page,
        page: aiSearchPagePreview(page.page),
      })),
    },
    headline: defaultAiSearchDeliveryCopy.headline(event.evidence),
    matchingItemCount: event.evidence.matchingItemCount,
    subject: event.subject,
  };
}

export function keyedAlertDeliveryLines(
  payload: KeyedAlertDeliveryPayload,
  limit?: number,
  copy: AiSearchDeliveryCopy = defaultAiSearchDeliveryCopy,
) {
  return copy.lines(payload.subject, payload.evidence, limit);
}

export function renderAlertEmailBody(
  payload: TriggeredAlertDeliveryPayload,
  copy: AiSearchDeliveryCopy = defaultAiSearchDeliveryCopy,
) {
  const headline = payload.subject ? copy.headline(payload.evidence) : payload.headline;
  const action = payload.subject ? copy.action : payload.action;
  const heading = `<p><strong>${escapeHtml(headline)}</strong></p><p>${escapeHtml(action)}</p>`;
  const text = `${headline}\n\n${action}`;
  if (!payload.subject) return { html: heading, text };
  const lines = keyedAlertDeliveryLines(payload, undefined, copy);
  return {
    html: `${heading}<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
    text: [text, "", ...lines].join("\n"),
  };
}

export function slackEvidenceLine(line: string) {
  // This is the complete escaping required for Slack mrkdwn text fields.
  // nosemgrep: javascript.audit.detect-replaceall-sanitization.detect-replaceall-sanitization
  return line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
