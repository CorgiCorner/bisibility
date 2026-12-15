import "server-only";

import type { AiSearchAlertPage } from "@/lib/alerts/ai-search-evidence";
import {
  AI_SEARCH_METRIC_CHANGE,
  aiSearchRuleParamsSchema,
} from "@/lib/alerts/ai-search-rule-params";
import type {
  AlertRuleView,
  TriggeredAlertFeedView,
  TriggeredAlertView,
} from "@/lib/alerts/alert-data";
import { loadAlertItemPreviews } from "@/lib/alerts/alert-item-previews";
import { getRequestAlertKeywordData } from "@/lib/alerts/alert-request-data";
import { readAlertSubject } from "@/lib/alerts/alert-subject";
import { storedDeliveryCounts, storedDeliverySummary } from "@/lib/alerts/delivery-counts";
import { logSkippedAlertEvent, readKeyedAlertEvent } from "@/lib/alerts/keyed-alert-event";
import { type AlertConditionTypeInput, alertConditionTypes } from "@/lib/alerts/schema";
import {
  legacyPositionText,
  legacyRelativeTime,
  legacyWebhookEndpointLabel,
  payloadString,
  payloadStrings,
} from "@/lib/api/alert-payload-values";
import { type PublicIdPrefix, parsePublicId } from "@/lib/db/public-id";
import type { Prisma } from "@/lib/generated/prisma/client";
import { loadAlertDeliveryOutcomes } from "./alert-delivery-outcomes";
import { loadAlerts, loadRules } from "./alert-read-store";

export type AlertFeedQuery = {
  marketsByLocation?: ReadonlyMap<string, { id: string; label: string; language: string }>;
  where?: readonly Prisma.TriggeredAlertWhereInput[];
};

function requiredPublicId(value: string | null, resource: string, prefix: PublicIdPrefix) {
  if (!value || parsePublicId(value)?.prefix !== prefix) {
    throw new Error(`${resource} public ID is not available.`);
  }
  return value;
}
function scopeValues(
  rule: {
    targetType: string;
    targets: {
      keywordId: string | null;
      tag?: { name: string } | null;
    }[];
  },
  keywordLabels: ReadonlyMap<string, string>,
) {
  return rule.targets
    .map((target) => (target.keywordId ? keywordLabels.get(target.keywordId) : target.tag?.name))
    .filter((name): name is string => Boolean(name));
}
function ruleView(
  rule: Awaited<ReturnType<typeof loadRules>>[number],
  keywordLabels: ReadonlyMap<string, string>,
): AlertRuleView {
  const changePct = rule.changePct == null ? null : Number(rule.changePct);
  const params =
    rule.conditionType === AI_SEARCH_METRIC_CHANGE
      ? aiSearchRuleParamsSchema.safeParse({ ...rule, changePct })
      : null;

  return {
    ...(params?.success ? { aiSearchParams: params.data } : {}),
    changePct,
    channels: rule.channels,
    conditionType: rule.conditionType,
    competitorDomain: rule.competitorDomain,
    dropPositions: rule.dropPositions,
    enabled: rule.enabled,
    firedThisWeek: rule.triggered.length,
    id: requiredPublicId(rule.publicId, "Alert rule", "alr"),
    marketIds: rule.markets.map(({ projectMarket }) =>
      requiredPublicId(projectMarket.publicId, "Project market", "pmkt"),
    ),
    name: rule.name,
    period: rule.targetKey
      ? "ai_search_window"
      : rule.conditionType === "ctr_drop"
        ? "ctr_baseline"
        : "each_check",
    ...(rule.targetKey ? { targetKey: rule.targetKey } : {}),
    recipientIds: rule.recipients.map(({ user }) =>
      requiredPublicId(user.publicId, "Recipient", "usr"),
    ),
    scope: {
      labels: rule.targetKey ? [rule.targetKey] : scopeValues(rule, keywordLabels),
      targetType: rule.targetType,
    },
    serpFeature: rule.serpFeature,
    severity: rule.severity,
    status: rule.enabled ? "active" : "paused",
    targetIds: rule.targets.flatMap((target) =>
      target.keyword?.publicId
        ? [requiredPublicId(target.keyword.publicId, "Keyword", "kw")]
        : target.tag?.publicId
          ? [requiredPublicId(target.tag.publicId, "Tag", "tag")]
          : [],
    ),
    targetType: rule.targetType,
    thresholdPosition: rule.thresholdPosition,
    topN: rule.topN,
  };
}
type AlertRow = Awaited<ReturnType<typeof loadAlerts>>[number];
type KeywordAlertRow = AlertRow & {
  keyword: NonNullable<AlertRow["keyword"]>;
  keywordId: string;
};

function isKeywordAlert(alert: AlertRow): alert is KeywordAlertRow {
  return alert.subjectKind === "keyword" && alert.keyword != null && alert.keywordId != null;
}

function alertView(
  alert: KeywordAlertRow,
  keywordLabels: ReadonlyMap<string, string>,
  marketsByLocation: AlertFeedQuery["marketsByLocation"],
): TriggeredAlertView {
  const payload = alert.payload;
  const severity = payloadString(payload, "severity") ?? alert.rule.severity;
  const market = marketsByLocation?.get(alert.keyword.locationId);
  const visibleSeverity = severity === "info" || severity === "urgent" ? severity : "warning";
  return {
    action: payloadString(payload, "action") ?? "Review the latest rank check.",
    ctas: payloadStrings(payload, "ctas") ?? ["Open keyword"],
    current: payloadString(payload, "current") ?? legacyPositionText(alert.afterPosition),
    deliveryAttempts: alert.deliveryAttempts.map((attempt) => ({
      ...(storedDeliveryCounts(attempt) ? { counts: storedDeliveryCounts(attempt) } : {}),
      channel: attempt.channel,
      error: attempt.error,
      status: attempt.status,
      webhookEndpointId: attempt.webhookEndpoint
        ? requiredPublicId(attempt.webhookEndpoint.publicId, "Webhook endpoint", "we")
        : null,
      webhookEndpointLabel: legacyWebhookEndpointLabel(attempt.channel, attempt.webhookEndpoint),
      when: legacyRelativeTime(attempt.attemptedAt),
    })),
    deliveryState: alert.deliveryState,
    feedMeta: {
      engine: "Google",
      ...(alert.keyword.locationRef.languageLabel
        ? { language: alert.keyword.locationRef.languageLabel }
        : {}),
      ...(market ? { market: { id: market.id, label: market.label } } : {}),
      module: "rank",
      severity: visibleSeverity,
      source: "RANK",
    },
    headline: payloadString(payload, "headline") ?? alert.rule.name,
    id: requiredPublicId(alert.publicId, "Triggered alert", "al"),
    keyword: keywordLabels.get(alert.keywordId) ?? "Unknown keyword",
    location: alert.keyword.locationRef.displayName,
    device: alert.keyword.device,
    previous: payloadString(payload, "previous") ?? legacyPositionText(alert.beforePosition),
    rankingUrl: payloadString(payload, "rankingUrl"),
    rule: alert.rule.name,
    severity: visibleSeverity,
    targetUrl: payloadString(payload, "targetUrl"),
    unread: alert.status === "firing",
    when: legacyRelativeTime(alert.firedAt),
  };
}

function alertFeedView(
  alert: Awaited<ReturnType<typeof loadAlerts>>[number],
  keywordLabels: ReadonlyMap<string, string>,
  marketsByLocation: AlertFeedQuery["marketsByLocation"],
  pages: readonly AiSearchAlertPage[],
): TriggeredAlertFeedView | null {
  const subject = readAlertSubject(alert);
  const subjectEvent = readKeyedAlertEvent(subject, alert.payload, pages);
  if (!subject || (subject.kind === "keyword" ? !alert.keyword : !subjectEvent)) return null;
  const market = alert.keyword && marketsByLocation?.get(alert.keyword.locationId);
  const storedSeverity = payloadString(alert.payload, "severity") ?? alert.rule.severity;
  const visibleSeverity =
    storedSeverity === "info" || storedSeverity === "urgent" ? storedSeverity : "warning";

  const rawPayloadCondition = payloadString(alert.payload, "conditionType");
  const payloadConditionType =
    rawPayloadCondition &&
    ((alertConditionTypes as readonly string[]).includes(rawPayloadCondition) ||
      rawPayloadCondition === AI_SEARCH_METRIC_CHANGE)
      ? (rawPayloadCondition as AlertConditionTypeInput)
      : null;

  return {
    ...(alert.deliverySummary
      ? { deliverySummary: storedDeliverySummary(alert.deliverySummary) }
      : {}),
    ...(alert.acknowledgedAt
      ? {
          acknowledgedAt: alert.acknowledgedAt.toISOString(),
          acknowledgedByName: alert.acknowledgedByName,
        }
      : {}),
    afterPosition: alert.afterPosition,
    beforePosition: alert.beforePosition,
    condition: {
      changePct:
        subjectEvent?.evidence.thresholdPct ??
        (alert.rule.changePct === null ? null : Number(alert.rule.changePct)),
      competitorDomain:
        payloadString(alert.payload, "competitorDomain") ?? alert.rule.competitorDomain,
      dropPositions: alert.rule.dropPositions,
      serpFeature: alert.rule.serpFeature,
      thresholdPosition: alert.rule.thresholdPosition,
      topN: alert.rule.topN,
    },
    conditionType: subjectEvent?.conditionType ?? payloadConditionType ?? alert.rule.conditionType,
    deliveryAttempts: alert.deliveryAttempts.map((attempt) => ({
      attemptedAt: attempt.attemptedAt.toISOString(),
      ...(storedDeliveryCounts(attempt) ? { counts: storedDeliveryCounts(attempt) } : {}),
      channel: attempt.channel,
      error: attempt.error,
      status: attempt.status,
      webhookEndpoint: attempt.webhookEndpoint
        ? {
            id: requiredPublicId(attempt.webhookEndpoint.publicId, "Webhook endpoint", "we"),
            label: attempt.webhookEndpoint.description?.trim() || attempt.webhookEndpoint.url,
          }
        : null,
    })),
    deliveryState: alert.deliveryState,
    device: alert.keyword?.device ?? null,
    ...(subjectEvent ? { subjectEvent } : {}),
    feedMeta: alert.keyword
      ? {
          engine: "Google",
          ...(alert.keyword.locationRef.languageLabel
            ? { language: alert.keyword.locationRef.languageLabel }
            : {}),
          ...(market ? { market: { id: market.id, label: market.label } } : {}),
          module: "rank",
          severity: visibleSeverity,
          source: "RANK",
        }
      : { severity: visibleSeverity },
    firedAt: alert.firedAt.toISOString(),
    id: requiredPublicId(alert.publicId, "Triggered alert", "al"),
    keyword: alert.keywordId ? (keywordLabels.get(alert.keywordId) ?? null) : null,
    rankingUrl: payloadString(alert.payload, "rankingUrl"),
    rule: alert.rule.name,
    severity: visibleSeverity,
    targetUrl: payloadString(alert.payload, "targetUrl"),
    unread: alert.status === "firing",
  };
}

export { getAlertFeedStats } from "./alert-feed-stats";
export async function listAlertRuleViews(
  projectId: string,
  includeAiSearch = false,
): Promise<AlertRuleView[]> {
  const [rules, keywordData] = await Promise.all([
    loadRules(projectId, includeAiSearch),
    getRequestAlertKeywordData(projectId),
  ]);
  return rules.map((rule) => ruleView(rule, keywordData.labels));
}
export async function listTriggeredAlertViews(
  projectId: string,
  query: AlertFeedQuery = {},
): Promise<TriggeredAlertView[]> {
  const [alerts, keywordData] = await Promise.all([
    loadAlerts(projectId, query.where, true),
    getRequestAlertKeywordData(projectId),
  ]);
  return alerts
    .filter(isKeywordAlert)
    .map((alert) => alertView(alert, keywordData.labels, query.marketsByLocation));
}

export async function listTriggeredAlertFeedViews(
  projectId: string,
  query: AlertFeedQuery = {},
): Promise<TriggeredAlertFeedView[]> {
  const [alerts, keywordData] = await Promise.all([
    loadAlerts(projectId, query.where),
    getRequestAlertKeywordData(projectId),
  ]);
  const [deliveryOutcomes, previews] = await Promise.all([
    loadAlertDeliveryOutcomes(
      alerts
        .filter((alert) => storedDeliverySummary(alert.deliverySummary).length === 0)
        .map((alert) => alert.id),
    ),
    loadAlertItemPreviews(alerts),
  ]);
  return alerts.flatMap((alert) => {
    const view = alertFeedView(
      alert,
      keywordData.labels,
      query.marketsByLocation,
      previews.get(alert.id) ?? [],
    );
    if (!view) {
      logSkippedAlertEvent("feed", alert.id, alert.subjectKind);
      return [];
    }
    return [{ ...view, deliveryOutcomes: deliveryOutcomes.get(alert.id) }];
  });
}
