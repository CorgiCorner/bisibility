import type { KeyedAlertEvent } from "./keyed-alert-event";

/**
 * Public presentation data for alert email, Slack, notifications, and webhooks.
 * Database and Temporal activity inputs carry the raw triggered-alert primary key
 * separately as `triggeredAlertId`.
 */
type CommonAlertDeliveryPayload = {
  action: string;
  alertId: string;
  conditionType: string;
  firedAt: string;
  headline: string;
  projectDomain: string;
  projectId: string;
  ruleId: string;
  ruleName: string;
  test?: boolean;
};

export type KeywordAlertDeliveryPayload = CommonAlertDeliveryPayload & {
  afterPosition: number | null;
  beforePosition: number | null;
  keyword: string;
  keywordId: string;
  // Queued keyword payloads predate the subject field, so its absence means a keyword event.
  subject?: never;
};

/** A non-keyword event: neutral subject plus a bounded preview of its evidence. */
export type KeyedAlertDeliveryPayload = CommonAlertDeliveryPayload &
  KeyedAlertEvent & { matchingItemCount: number };

export type AlertExternalDeliveryPayload = KeywordAlertDeliveryPayload | KeyedAlertDeliveryPayload;

// Kept as an alias while existing delivery renderers migrate to the explicit name.
export type TriggeredAlertDeliveryPayload = AlertExternalDeliveryPayload;
