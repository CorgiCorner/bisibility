import "server-only";

import { setTimeout } from "node:timers/promises";
import { prisma } from "../db/prisma";
import { deploymentMode } from "../deployment/deployment";
import { VERIFICATION_MAX_AGE_MS } from "../domain-verification/model";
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
                // The runner applies the exact rule for the current domain. This only narrows the batch.
                domainVerifications: {
                  some: {
                    revokedAt: null,
                    verifiedAt: { gt: new Date(Date.now() - VERIFICATION_MAX_AGE_MS) },
                  },
                },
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
