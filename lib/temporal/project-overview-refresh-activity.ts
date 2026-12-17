import "server-only";

import { setTimeout } from "node:timers/promises";
import { prisma } from "../db/prisma";
import { deploymentMode } from "../deployment/deployment";
import { readOverviewRefreshPolicy } from "../project-overview-refresh/policy";
import { refreshProjectOverview } from "../project-overview-refresh/runner";

export async function refreshProjectOverviewBatchActivity(cursor: string | null) {
  const policy = await readOverviewRefreshPolicy();
  if (!policy.enabled) return null;

  const isCloud = deploymentMode() === "cloud";
  const projects = await prisma.project.findMany({
    where: {
      owner: { deactivatedAt: null },
      isSample: false,
      writeMode: "active",
      domain: { not: null },
      OR: [
        ...(isCloud
          ? [
              {
                domainVerifiedAt: { not: null },
                OR: [
                  { overviewSchedule: { is: null } },
                  { overviewSchedule: { is: { domainOverviewCadence: { not: "off" } } } },
                  { overviewSchedule: { is: { siteAuditCadence: { in: ["weekly", "monthly"] } } } },
                ],
              },
            ]
          : []),
        ...(policy.allowProjectOptIn
          ? [
              {
                overviewSchedule: {
                  is: {
                    OR: [
                      { domainOverviewCadence: { in: ["daily", "weekly", "monthly"] } },
                      { backlinksCadence: "monthly" },
                      { siteAuditCadence: { in: ["weekly", "monthly"] } },
                    ],
                  },
                },
              },
            ]
          : []),
      ],
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: 20,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  for (const project of projects) {
    const result = await refreshProjectOverview(project.id);
    if (result.status !== "skipped") await setTimeout(1_000);
  }
  return projects.length === 20 ? (projects.at(-1)?.id ?? null) : null;
}
