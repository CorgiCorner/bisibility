import "server-only";

import { prisma } from "@/lib/db/prisma";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { enqueueAlertDigestJob } from "@/lib/temporal/alert-delivery-client";
import type { AiSearchAlertPage } from "./ai-search-evidence";
import { loadAlertItemPreviews } from "./alert-item-previews";
import { recordSuppressed, reserveDeliveryBudgetOnce, utcDay } from "./daily-cap";
import {
  claimPendingDigest,
  createDeliveryClaimToken,
  recoverStaleDigestClaims,
  releaseUnsubmittedDigestClaim,
} from "./digest-claims";
import {
  deliveryPayload,
  type PendingAlertDigestRecord,
  pendingAlertInclude,
  requireDigestPublicId,
} from "./digest-record";

export type { PendingAlertDigestRecord } from "./digest-record";

import { renderAlertDigest } from "./digest-render";
import type { AlertDigestJob } from "./digest-types";
import { logSkippedAlertEvent } from "./keyed-alert-event";
import { ALERT_DIGEST_JOB_MAX_ALERTS, PENDING_ALERT_FLUSH_BATCH_LIMIT } from "./limits";
import { sendAlertOverflowNotice } from "./overflow-notice";
import { filterAlertEmailRecipients, resolveAlertRuleRecipients } from "./recipients";
import { deliverableAlertWhere } from "./transitions";

export type FlushAlertDigestsResult = {
  alertsQueued: number;
  alertsSuppressed: number;
  digestsQueued: number;
  groupsFailed: number;
};

export type FlushAlertDigestDependencies = {
  enqueueDigestJob: typeof enqueueAlertDigestJob;
  sendOverflowNotice: typeof sendAlertOverflowNotice;
};

export type FlushAlertDigestCheckpoint = (details: {
  groupIndex: number;
  ruleId: string;
}) => Promise<void> | void;

const defaultDependencies: FlushAlertDigestDependencies = {
  enqueueDigestJob: enqueueAlertDigestJob,
  sendOverflowNotice: sendAlertOverflowNotice,
};

type DigestBuildContext = {
  createdAt: Date;
  deliveryClaimToken: string;
  suppressedByRule: ReadonlyMap<string, number>;
  previews?: ReadonlyMap<string, readonly AiSearchAlertPage[]>;
};

// Keep webhook contracts in different jobs so delivery and retries are independently fenced.
function groupDigestAlerts(alerts: PendingAlertDigestRecord[]) {
  const groups = new Map<string, PendingAlertDigestRecord[]>();
  for (const alert of alerts) {
    const key = `${alert.ruleId}:${alert.subjectKind}`;
    const group = groups.get(key) ?? [];
    group.push(alert);
    groups.set(key, group);
  }
  return groups.values();
}

export function buildAlertDigestGroups(
  pendingAlerts: PendingAlertDigestRecord[],
  context: DigestBuildContext,
): AlertDigestJob[] {
  return [...groupDigestAlerts(pendingAlerts)].map((group) => {
    const first = group[0];
    if (!first) throw new Error("Alert digest group cannot be empty.");
    const recipients = resolveAlertRuleRecipients(first.rule);
    const alerts = group.flatMap(
      (alert) => deliveryPayload(alert, context.previews?.get(alert.id)) ?? [],
    );
    const conditionType = alerts[0]?.subject ? alerts[0].conditionType : first.rule.conditionType;
    const rendered = renderAlertDigest({
      alerts,
      conditionType,
      createdAt: context.createdAt,
      projectDomain: trackedProjectDomain(first.rule.project.domain) ?? "",
      projectId: requireDigestPublicId(first.rule.project.publicId, "prj"),
      projectName: first.rule.project.name,
      ruleId: requireDigestPublicId(first.rule.publicId, "alr"),
      ruleName: first.rule.name,
      suppressedTodayCount: context.suppressedByRule.get(first.ruleId) ?? 0,
    });
    return {
      alertIds: group.map((alert) => alert.id),
      alerts,
      channels: first.rule.channels,
      conditionType,
      createdAt: context.createdAt.toISOString(),
      deliveryClaimToken: context.deliveryClaimToken,
      email: rendered.email,
      emailRecipientsConfigured: recipients.length > 0,
      projectDomain: trackedProjectDomain(first.rule.project.domain) ?? "",
      projectId: first.rule.project.id,
      projectName: first.rule.project.name,
      recipients,
      ruleId: first.ruleId,
      ruleName: first.rule.name,
      slackConnection: first.rule.project.slackConnection,
      slackText: rendered.slackText,
      suppressedTodayCount: context.suppressedByRule.get(first.ruleId) ?? 0,
      webhookBody: rendered.webhookBody,
      webhookEndpointIds: first.rule.project.webhookEndpoints.map(({ id }) => id),
    };
  });
}

async function suppressedToday(ruleId: string, now: Date) {
  const stat = await prisma.alertRuleDailyStat.findUnique({
    select: { suppressedCount: true },
    where: { ruleId_day: { day: utcDay(now), ruleId } },
  });
  return stat?.suppressedCount ?? 0;
}

async function suppressGroup(
  group: PendingAlertDigestRecord[],
  deliveryClaimToken: string,
  now: Date,
  dependencies: FlushAlertDigestDependencies,
  notify: boolean,
) {
  const first = group[0];
  if (!first) return;
  const ids = group.map((alert) => alert.id);
  const suppression = await prisma.triggeredAlert.updateMany({
    data: {
      deliveryClaimedAt: null,
      deliveryClaimToken: null,
      deliveryState: "suppressed",
    },
    where: { deliveryClaimToken, deliveryState: "digesting", id: { in: ids } },
  });
  if (suppression.count === 0) return;
  const suppressed = await recordSuppressed(first.ruleId, now, group.length);
  if (notify && suppressed.overflowNoticeDue) {
    await dependencies.sendOverflowNotice({
      channels: first.rule.channels,
      projectId: first.rule.project.id,
      projectPublicId: requireDigestPublicId(first.rule.project.publicId, "prj"),
      ruleId: first.ruleId,
      rulePublicId: requireDigestPublicId(first.rule.publicId, "alr"),
      ruleName: first.rule.name,
      slackConnection: first.rule.project.slackConnection,
      suppressedCount: group.length,
      webhooks: first.rule.project.webhookEndpoints.filter((endpoint) => endpoint.enabled),
    });
  }
}

// An event this release cannot render is skipped, never sent as a keyword event, so it
// cannot hold the batch or fail a digest that also carries known events.
async function skipUnrenderableAlerts(
  pending: PendingAlertDigestRecord[],
  previews: ReadonlyMap<string, readonly AiSearchAlertPage[]>,
) {
  const unknown = pending.filter((alert) => !deliveryPayload(alert, previews.get(alert.id)));
  if (!unknown.length) return pending;
  for (const alert of unknown) {
    logSkippedAlertEvent("digest", alert.id, alert.subjectKind);
  }
  await prisma.triggeredAlert.updateMany({
    data: { deliveryState: "skipped" },
    where: { deliveryState: "digest_pending", id: { in: unknown.map(({ id }) => id) } },
  });
  return pending.filter((alert) => !unknown.includes(alert));
}

export async function flushAlertDigests(
  now = new Date(),
  dependencies: FlushAlertDigestDependencies = defaultDependencies,
  checkpoint?: FlushAlertDigestCheckpoint,
): Promise<FlushAlertDigestsResult> {
  const deliveryClaimToken = createDeliveryClaimToken();
  await recoverStaleDigestClaims(now);
  await prisma.triggeredAlert.updateMany({
    data: { deliveryState: "skipped" },
    where: { deliveryState: "digest_pending", NOT: deliverableAlertWhere(now) },
  });
  const pending = await prisma.triggeredAlert.findMany({
    include: pendingAlertInclude,
    orderBy: [{ firedAt: "asc" }, { id: "asc" }],
    take: PENDING_ALERT_FLUSH_BATCH_LIMIT,
    where: { deliveryState: "digest_pending", ...deliverableAlertWhere(now) },
  });
  const previews = await loadAlertItemPreviews(pending);
  const groups = groupDigestAlerts(await skipUnrenderableAlerts(pending, previews));

  const result: FlushAlertDigestsResult = {
    alertsQueued: 0,
    alertsSuppressed: 0,
    digestsQueued: 0,
    groupsFailed: 0,
  };
  let groupIndex = 0;
  for (const group of groups) {
    const first = group[0];
    if (!first) continue;
    groupIndex += 1;
    await checkpoint?.({ groupIndex, ruleId: first.ruleId });
    // A property can report three search types in one batch, each with page evidence.
    const maxAlerts = first.subjectKind !== "keyword" ? 3 : ALERT_DIGEST_JOB_MAX_ALERTS;
    const digestGroup = group.slice(0, maxAlerts);
    const digestIds = digestGroup.map((alert) => alert.id);
    const digestFirst = digestGroup[0];
    if (!digestFirst) continue;
    const claimed = await claimPendingDigest(digestIds, deliveryClaimToken, now);
    if (claimed.count !== digestIds.length) {
      await releaseUnsubmittedDigestClaim(digestIds, deliveryClaimToken);
      result.groupsFailed += 1;
      continue;
    }
    try {
      const budget = await reserveDeliveryBudgetOnce({
        alertId: (digestGroup.find((alert) => alert.deliveryBudgetReservedAt) ?? digestFirst).id,
        deliveryClaimToken,
        deliveryState: "digesting",
        now,
        ruleId: first.ruleId,
      });
      if (!budget.granted) {
        await suppressGroup(digestGroup, deliveryClaimToken, now, dependencies, true);
        result.alertsSuppressed += digestGroup.length;
        continue;
      }
      const recipients = await filterAlertEmailRecipients(
        first.rule.project.id,
        resolveAlertRuleRecipients(first.rule),
      );
      const suppressedByRule = new Map([[first.ruleId, await suppressedToday(first.ruleId, now)]]);
      const job = buildAlertDigestGroups(digestGroup, {
        createdAt: now,
        deliveryClaimToken,
        previews,
        suppressedByRule,
      })[0];
      if (!job) continue;
      job.recipients = recipients;
      await dependencies.enqueueDigestJob(job);
      result.digestsQueued += 1;
      result.alertsQueued += digestGroup.length;
    } catch {
      await releaseUnsubmittedDigestClaim(digestIds, deliveryClaimToken);
      result.groupsFailed += 1;
    }
  }
  return result;
}
