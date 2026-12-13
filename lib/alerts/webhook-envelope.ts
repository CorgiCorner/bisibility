import { isPublicIdOfType, type PublicIdPrefix } from "@/lib/db/public-id";
import type {
  KeyedAlertDeliveryPayload,
  KeywordAlertDeliveryPayload,
  TriggeredAlertDeliveryPayload,
} from "./alert-delivery-payload";
import {
  type KeyedAlertWebhookEvidence,
  type KeyedAlertWebhookSubject,
  keyedAlertWebhookEvidence,
  keyedAlertWebhookSubject,
} from "./keyed-alert-webhook";

export const ALERT_WEBHOOK_ENVELOPE_CONTRACT = {
  events: {
    dailyCapReached: "alert.daily_cap_reached",
    digest: "alert.digest",
    fired: "alert.fired",
    test: "webhook.test",
  },
  schemaVersion: 3,
} as const;

export const SUBJECT_WEBHOOK = {
  digest: "alert.subject.digest",
  fired: "alert.subject.fired",
  schemaVersion: 1,
} as const;

export type AlertWebhookEvent =
  (typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events)[keyof typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events];

/**
 * Version 3 is the final public-ID prefix contract. Internal Temporal identifiers stay
 * in worker inputs and never appear in this payload.
 */
type VersionedAlertWebhookEnvelope<TEvent extends AlertWebhookEvent, TData> = {
  created_at: string;
  data: TData;
  event: TEvent;
  schemaVersion: typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.schemaVersion;
};

type AlertDigestWebhookData<Payload> = {
  alert_count: number;
  alerts: Payload[];
  condition_type: string;
  project_domain: string;
  project_id: string;
  rule_id: string;
  rule_name: string;
  suppressed_today_count: number;
};

export type AlertDailyCapReachedWebhookData = {
  project_id: string;
  rule_id: string;
  rule_name: string;
  suppressed_count: number;
};

type KeywordAlertWebhookPayload = {
  action: string;
  after_position: number | null;
  alert_id: string;
  before_position: number | null;
  condition_type: string;
  fired_at: string;
  headline: string;
  keyword: string;
  keyword_id: string;
  project_domain: string;
  project_id: string;
  rule_id: string;
  rule_name: string;
  test?: boolean;
};

type KeyedAlertWebhookPayload = Omit<
  KeywordAlertWebhookPayload,
  "after_position" | "before_position" | "keyword" | "keyword_id"
> & {
  evidence: KeyedAlertWebhookEvidence;
  subject: KeyedAlertWebhookSubject;
};
type SubjectWebhookEnvelope<Event, Data> = {
  created_at: string;
  data: Data;
  event: Event;
  schemaVersion: typeof SUBJECT_WEBHOOK.schemaVersion;
};

export type WebhookTestData = {
  project_domain: string;
  project_id: string;
  webhook_id?: string;
};

export type AlertFiredWebhookEnvelope = VersionedAlertWebhookEnvelope<
  typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.fired,
  KeywordAlertWebhookPayload
>;

export type AlertDigestWebhookEnvelope =
  | VersionedAlertWebhookEnvelope<
      typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.digest,
      AlertDigestWebhookData<KeywordAlertWebhookPayload>
    >
  | SubjectWebhookEnvelope<
      typeof SUBJECT_WEBHOOK.digest,
      AlertDigestWebhookData<KeyedAlertWebhookPayload>
    >;

type SubjectFiredWebhookEnvelope = SubjectWebhookEnvelope<
  typeof SUBJECT_WEBHOOK.fired,
  KeyedAlertWebhookPayload
>;

export type AlertDeliveryWebhookEvent = (
  | AlertFiredWebhookEnvelope
  | SubjectFiredWebhookEnvelope
  | AlertDigestWebhookEnvelope
)["event"];

export type AlertDailyCapReachedWebhookEnvelope = VersionedAlertWebhookEnvelope<
  typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.dailyCapReached,
  AlertDailyCapReachedWebhookData
>;

export type WebhookTestEnvelope = VersionedAlertWebhookEnvelope<
  typeof ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.test,
  WebhookTestData
>;

export type AlertWebhookEnvelope =
  | AlertDailyCapReachedWebhookEnvelope
  | AlertDigestWebhookEnvelope
  | AlertFiredWebhookEnvelope
  | SubjectFiredWebhookEnvelope
  | WebhookTestEnvelope;

function buildAlertWebhookEnvelope<TEvent extends AlertWebhookEvent, TData>(
  event: TEvent,
  data: TData,
  createdAt: string,
): VersionedAlertWebhookEnvelope<TEvent, TData> {
  return {
    created_at: createdAt,
    data,
    event,
    schemaVersion: ALERT_WEBHOOK_ENVELOPE_CONTRACT.schemaVersion,
  };
}

function keyedPayload(data: KeyedAlertDeliveryPayload): KeyedAlertWebhookPayload {
  return {
    action: data.action,
    alert_id: requireWebhookPublicId(data.alertId, "al"),
    condition_type: data.conditionType,
    evidence: keyedAlertWebhookEvidence(data),
    fired_at: data.firedAt,
    headline: data.headline,
    project_domain: data.projectDomain,
    project_id: requireWebhookPublicId(data.projectId, "prj"),
    rule_id: requireWebhookPublicId(data.ruleId, "alr"),
    rule_name: data.ruleName,
    subject: keyedAlertWebhookSubject(data),
    ...(data.test === undefined ? {} : { test: data.test }),
  };
}

function keywordPayload(data: KeywordAlertDeliveryPayload): KeywordAlertWebhookPayload {
  return {
    action: data.action,
    after_position: data.afterPosition,
    alert_id: requireWebhookPublicId(data.alertId, "al"),
    before_position: data.beforePosition,
    condition_type: data.conditionType,
    fired_at: data.firedAt,
    headline: data.headline,
    keyword: data.keyword,
    keyword_id: requireWebhookPublicId(data.keywordId, "kw"),
    project_domain: data.projectDomain,
    project_id: requireWebhookPublicId(data.projectId, "prj"),
    rule_id: requireWebhookPublicId(data.ruleId, "alr"),
    rule_name: data.ruleName,
    ...(data.test === undefined ? {} : { test: data.test }),
  };
}

function requireWebhookPublicId(value: string, prefix: PublicIdPrefix) {
  if (!isPublicIdOfType(value, prefix)) {
    throw new Error(`Alert webhook payload requires a v3 ${prefix} public ID.`);
  }
  return value;
}

export function buildAlertFiredWebhookBody(
  data: TriggeredAlertDeliveryPayload,
  createdAt = new Date().toISOString(),
): AlertFiredWebhookEnvelope | SubjectFiredWebhookEnvelope {
  if (data.subject) {
    return {
      created_at: createdAt,
      data: keyedPayload(data),
      event: SUBJECT_WEBHOOK.fired,
      schemaVersion: SUBJECT_WEBHOOK.schemaVersion,
    };
  }
  return buildAlertWebhookEnvelope(
    ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.fired,
    keywordPayload(data),
    createdAt,
  );
}

export function buildAlertDigestWebhookBody(
  data: AlertDigestWebhookData<TriggeredAlertDeliveryPayload>,
  createdAt: string,
): AlertDigestWebhookEnvelope {
  if (data.alerts.every((alert) => !alert.subject)) {
    return buildAlertWebhookEnvelope(
      ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.digest,
      { ...data, alerts: data.alerts.map(keywordPayload) },
      createdAt,
    );
  }
  if (data.alerts.every((alert) => !!alert.subject)) {
    return {
      created_at: createdAt,
      data: { ...data, alerts: data.alerts.map(keyedPayload) },
      event: SUBJECT_WEBHOOK.digest,
      schemaVersion: SUBJECT_WEBHOOK.schemaVersion,
    };
  }
  throw new Error("Webhook digests must group keyword and non-keyword alerts separately.");
}

export function buildAlertDailyCapReachedWebhookBody(
  data: {
    projectId: string;
    ruleId: string;
    ruleName: string;
    suppressedCount: number;
  },
  createdAt: string,
): AlertDailyCapReachedWebhookEnvelope {
  return buildAlertWebhookEnvelope(
    ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.dailyCapReached,
    {
      project_id: requireWebhookPublicId(data.projectId, "prj"),
      rule_id: requireWebhookPublicId(data.ruleId, "alr"),
      rule_name: data.ruleName,
      suppressed_count: data.suppressedCount,
    },
    createdAt,
  );
}

export function buildWebhookTestBody(
  data: { projectDomain: string; projectId: string; webhookId?: string | null },
  createdAt = new Date().toISOString(),
): WebhookTestEnvelope {
  return buildAlertWebhookEnvelope(
    ALERT_WEBHOOK_ENVELOPE_CONTRACT.events.test,
    {
      project_domain: data.projectDomain,
      project_id: requireWebhookPublicId(data.projectId, "prj"),
      ...(data.webhookId ? { webhook_id: requireWebhookPublicId(data.webhookId, "we") } : {}),
    },
    createdAt,
  );
}
