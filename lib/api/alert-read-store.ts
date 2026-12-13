import "server-only";

import { keywordAlertRuleWhere } from "@/lib/alerts/keyword-rule-filter";
import { visibleAlertSnoozeWhere } from "@/lib/alerts/snooze";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

export async function loadRules(projectId: string, includeAiSearch: boolean) {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  return prisma.alertRule.findMany({
    include: {
      markets: { include: { projectMarket: { select: { publicId: true } } } },
      recipients: { select: { user: { select: { publicId: true } } } },
      targets: {
        include: {
          keyword: { select: { publicId: true } },
          tag: { select: { name: true, publicId: true } },
        },
      },
      triggered: {
        select: { id: true },
        where: { firedAt: { gte: weekAgo } },
      },
    },
    orderBy: { createdAt: "desc" },
    where: { projectId, ...(includeAiSearch ? {} : keywordAlertRuleWhere) },
  });
}
export async function loadAlerts(
  projectId: string,
  where: readonly Prisma.TriggeredAlertWhereInput[] = [],
  keywordsOnly = false,
) {
  const now = new Date();
  const baseWhere = {
    firedAt: { gte: new Date(now.getTime() - 48 * 60 * 60 * 1000) },
    rule: { projectId },
    ...(keywordsOnly ? { subjectKind: "keyword" as const } : {}),
    ...visibleAlertSnoozeWhere(now),
  };
  return prisma.triggeredAlert.findMany({
    include: {
      deliveryAttempts: {
        include: {
          webhookEndpoint: { select: { description: true, publicId: true, url: true } },
        },
        orderBy: { attemptedAt: "desc" },
        take: 3,
      },
      keyword: {
        select: {
          device: true,
          locationId: true,
          locationRef: { select: { displayName: true, languageLabel: true } },
        },
      },
      rule: {
        select: {
          changePct: true,
          competitorDomain: true,
          conditionType: true,
          dropPositions: true,
          name: true,
          projectId: true,
          serpFeature: true,
          severity: true,
          thresholdPosition: true,
          topN: true,
        },
      },
    },
    orderBy: { firedAt: "desc" },
    take: 50,
    where: where.length ? { AND: [baseWhere, ...where] } : baseWhere,
  });
}
