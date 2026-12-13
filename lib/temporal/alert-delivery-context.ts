import { keyedAlertDeliveryFields } from "../alerts/keyed-alert-delivery";
import "server-only";

import { trackedProjectDomain } from "@/lib/schemas/project";
import { loadAlertItemPreviews } from "../alerts/alert-item-previews";
import { readAlertSubject } from "../alerts/alert-subject";
import type { AlertDeliveryChannel, AlertExternalDeliveryPayload } from "../alerts/delivery";
import { logSkippedAlertEvent, readKeyedAlertEvent } from "../alerts/keyed-alert-event";
import { alertPushMessage } from "../alerts/push-content";
import {
  type AlertEmailRecipient,
  filterAlertEmailRecipients,
  resolveAlertRuleRecipients,
} from "../alerts/recipients";
import { deliverableAlertWhere } from "../alerts/transitions";
import { prisma } from "../db/prisma";
import type { PushMessage } from "../notifications/apns";
import { type OwnedAlertInput, requireDeliveryPublicId } from "./alert-delivery-identity";

export {
  reserveAlertDeliveryBudgetActivity,
  sweepAlertDeliveriesActivity,
} from "./alert-delivery-admission";

export type AlertDeliveryContext = {
  channels: AlertDeliveryChannel[];
  /** Present when the rule delivers to mobile push. */
  push?: PushMessage | null;
  emailRecipientsConfigured?: boolean;
  payload: AlertExternalDeliveryPayload;
  projectInternalId: string;
  ruleInternalId?: string;
  recipients: AlertEmailRecipient[];
  slackConnectionId: string | null;
  triggeredAlertId: string;
  webhookEndpointIds: string[];
};

export async function claimAlertDeliveryActivity(input: OwnedAlertInput) {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 60 * 60_000);
  const result = await prisma.triggeredAlert.updateMany({
    data: {
      deliveryClaimedAt: now,
      deliveryClaimToken: input.deliveryClaimToken,
      deliveryState: "delivering",
    },
    where: {
      AND: [
        {
          OR: [
            { deliveryState: "pending" },
            { deliveryClaimToken: input.deliveryClaimToken, deliveryState: "delivering" },
            { deliveryClaimedAt: { lt: staleBefore }, deliveryState: "delivering" },
          ],
        },
        deliverableAlertWhere(now),
      ],
      id: input.alertId,
    },
  });
  if (result.count === 0) {
    await prisma.triggeredAlert.updateMany({
      data: {
        deliveryClaimedAt: null,
        deliveryClaimToken: null,
        deliveryState: "skipped",
      },
      where: {
        AND: [
          {
            OR: [
              { deliveryState: "pending" },
              { deliveryClaimToken: input.deliveryClaimToken, deliveryState: "delivering" },
            ],
          },
          { NOT: deliverableAlertWhere(now) },
        ],
        id: input.alertId,
      },
    });
  }
  return { claimed: result.count === 1 };
}

function payloadStrings(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { action: "", headline: "" };
  }
  const record = value as Record<string, unknown>;
  return {
    action: typeof record.action === "string" ? record.action : "",
    headline: typeof record.headline === "string" ? record.headline : "",
  };
}

export async function loadAlertDeliveryContextActivity(
  input: OwnedAlertInput,
): Promise<AlertDeliveryContext | null> {
  const alert = await prisma.triggeredAlert.findFirst({
    select: {
      afterPosition: true,
      beforePosition: true,
      firedAt: true,
      id: true,
      occurrenceKey: true,
      publicId: true,
      rankCheckId: true,
      keywordId: true,
      subjectKey: true,
      subjectKind: true,
      subjectScope: true,
      keyword: {
        select: {
          project: {
            select: {
              domain: true,
              id: true,
              publicId: true,
              slackConnection: { select: { enabled: true, id: true } },
              webhookEndpoints: { select: { id: true } },
            },
          },
          publicId: true,
          text: true,
        },
      },
      payload: true,
      rule: {
        select: {
          project: {
            select: {
              domain: true,
              id: true,
              publicId: true,
              slackConnection: { select: { enabled: true, id: true } },
              webhookEndpoints: { select: { id: true } },
            },
          },
          channels: true,
          conditionType: true,
          topN: true,
          createdBy: {
            select: { email: true, id: true },
          },
          id: true,
          publicId: true,
          name: true,
          recipients: { select: { user: { select: { email: true, id: true } } } },
        },
      },
    },
    where: {
      deliveryClaimToken: input.deliveryClaimToken,
      deliveryState: "delivering",
      id: input.alertId,
      ...deliverableAlertWhere(new Date()),
    },
  });
  if (!alert) {
    await prisma.triggeredAlert.updateMany({
      data: {
        deliveryClaimedAt: null,
        deliveryClaimToken: null,
        deliveryState: "skipped",
      },
      where: {
        deliveryClaimToken: input.deliveryClaimToken,
        deliveryState: "delivering",
        id: input.alertId,
        NOT: deliverableAlertWhere(new Date()),
      },
    });
    return null;
  }

  const subject = readAlertSubject(alert);
  const previews = await loadAlertItemPreviews([alert]);
  const event = readKeyedAlertEvent(subject, alert.payload, previews.get(alert.id) ?? []);
  if (!subject || (subject.kind === "keyword" ? !alert.keyword : !event)) {
    logSkippedAlertEvent("delivery", alert.id, alert.subjectKind);
    await prisma.triggeredAlert.updateMany({
      data: { deliveryClaimedAt: null, deliveryClaimToken: null, deliveryState: "skipped" },
      where: {
        deliveryClaimToken: input.deliveryClaimToken,
        deliveryState: "delivering",
        id: alert.id,
      },
    });
    return null;
  }
  const project = alert.keyword?.project ?? alert.rule.project;
  const presentation = payloadStrings(alert.payload);
  const configuredRecipients = resolveAlertRuleRecipients(alert.rule);
  const recipients = await filterAlertEmailRecipients(project.id, configuredRecipients);
  const common = {
    projectDomain: trackedProjectDomain(project.domain) ?? "",
    projectId: requireDeliveryPublicId(project.publicId, "prj"),
    ruleId: requireDeliveryPublicId(alert.rule.publicId, "alr"),
    ruleName: alert.rule.name,
  };
  const alertId = requireDeliveryPublicId(alert.publicId, "al");
  const firedAt = alert.firedAt.toISOString();
  const payload: AlertExternalDeliveryPayload = event
    ? { ...keyedAlertDeliveryFields(event), alertId, firedAt, ...common }
    : {
        ...presentation,
        afterPosition: alert.afterPosition,
        alertId,
        beforePosition: alert.beforePosition,
        conditionType: alert.rule.conditionType,
        firedAt,
        keyword: alert.keyword?.text ?? "",
        keywordId: requireDeliveryPublicId(alert.keyword?.publicId ?? null, "kw"),
        ...common,
      };
  return {
    channels: alert.rule.channels,
    emailRecipientsConfigured: configuredRecipients.length > 0,
    payload,
    push: alert.rule.channels.includes("push") ? alertPushMessage(alert.rule, payload) : null,
    projectInternalId: project.id,
    ruleInternalId: alert.rule.id,
    recipients,
    slackConnectionId: project.slackConnection?.enabled ? project.slackConnection.id : null,
    triggeredAlertId: alert.id,
    webhookEndpointIds: project.webhookEndpoints.map(({ id }) => id),
  };
}
