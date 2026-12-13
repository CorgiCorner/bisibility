import "server-only";

import { recordSuppressed, reserveDeliveryBudgetOnce } from "../alerts/daily-cap";
import { sendAlertOverflowNotice } from "../alerts/overflow-notice";
import { deliverableAlertWhere } from "../alerts/transitions";
import { prisma } from "../db/prisma";
import { startAlertDeliveryWorkflow } from "./alert-delivery-client";
import { type OwnedAlertInput, requireDeliveryPublicId } from "./alert-delivery-identity";

export async function reserveAlertDeliveryBudgetActivity(input: OwnedAlertInput) {
  const alert = await prisma.triggeredAlert.findFirst({
    select: {
      keyword: {
        select: {
          project: {
            select: {
              id: true,
              publicId: true,
              slackConnection: { select: { enabled: true, id: true } },
              webhookEndpoints: {
                where: { enabled: true },
                select: { hmacSecret: true, id: true, url: true },
              },
            },
          },
        },
      },
      rule: {
        select: {
          project: {
            select: {
              id: true,
              publicId: true,
              slackConnection: { select: { enabled: true, id: true } },
              webhookEndpoints: {
                where: { enabled: true },
                select: { hmacSecret: true, id: true, url: true },
              },
            },
          },
          channels: true,
          id: true,
          publicId: true,
          name: true,
        },
      },
    },
    where: {
      deliveryClaimToken: input.deliveryClaimToken,
      deliveryState: "delivering",
      id: input.alertId,
    },
  });
  if (!alert) return { granted: false };

  const now = new Date();
  const budget = await reserveDeliveryBudgetOnce({
    alertId: input.alertId,
    deliveryClaimToken: input.deliveryClaimToken,
    deliveryState: "delivering",
    now,
    ruleId: alert.rule.id,
  });
  if (budget.granted) return { granted: true };

  const suppression = await prisma.triggeredAlert.updateMany({
    data: {
      deliveryClaimedAt: null,
      deliveryClaimToken: null,
      deliveryState: "suppressed",
    },
    where: {
      deliveryClaimToken: input.deliveryClaimToken,
      deliveryState: "delivering",
      id: input.alertId,
    },
  });
  if (suppression.count === 0) return { granted: false };
  const suppressed = await recordSuppressed(alert.rule.id, now, 1);
  if (suppressed.overflowNoticeDue) {
    const project = alert.keyword?.project ?? alert.rule.project;
    await sendAlertOverflowNotice({
      channels: alert.rule.channels,
      projectId: project.id,
      projectPublicId: requireDeliveryPublicId(project.publicId, "prj"),
      ruleId: alert.rule.id,
      rulePublicId: requireDeliveryPublicId(alert.rule.publicId, "alr"),
      ruleName: alert.rule.name,
      slackConnection: project.slackConnection,
      suppressedCount: 1,
      webhooks: project.webhookEndpoints,
    });
  }
  return { granted: false };
}

export async function sweepAlertDeliveriesActivity(): Promise<{
  scanned: number;
  started: number;
}> {
  const now = Date.now();
  const staleCandidates = {
    OR: [
      { deliveryState: "pending" as const, firedAt: { lt: new Date(now - 2 * 60_000) } },
      {
        deliveryClaimedAt: { lt: new Date(now - 60 * 60_000) },
        deliveryState: "delivering" as const,
      },
    ],
  };
  await prisma.triggeredAlert.updateMany({
    data: {
      deliveryClaimedAt: null,
      deliveryClaimToken: null,
      deliveryState: "skipped",
    },
    where: { AND: [staleCandidates, { NOT: deliverableAlertWhere(new Date(now)) }] },
  });
  const alerts = await prisma.triggeredAlert.findMany({
    orderBy: { firedAt: "asc" },
    select: { id: true },
    take: 100,
    where: {
      AND: [staleCandidates, deliverableAlertWhere(new Date(now))],
    },
  });
  let started = 0;
  for (const { id } of alerts) {
    await startAlertDeliveryWorkflow(id)
      .then(() => {
        started += 1;
      })
      .catch(() => undefined);
  }
  return { scanned: alerts.length, started };
}
