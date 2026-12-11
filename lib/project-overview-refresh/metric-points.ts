import "server-only";

import { prisma } from "@/lib/db/prisma";

export type OverviewMetricPointInput = {
  projectId: string;
  source: "domain_overview" | "backlinks" | "site_audit";
  capturedAt?: Date;
  organicTraffic?: number | null;
  organicKeywords?: number | null;
  domainRating?: number | null;
  referringDomains?: number | null;
  healthScore?: number | null;
};

function nullableRounded(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}

/** Appends a compact metric sample used for weekly/monthly project-card sparklines. */
export async function recordOverviewMetricPoint(input: OverviewMetricPointInput): Promise<void> {
  try {
    const table = prisma.projectOverviewMetricPoint;
    if (!table || typeof table.create !== "function") return;
    await table.create({
      data: {
        projectId: input.projectId,
        source: input.source,
        capturedAt: input.capturedAt ?? new Date(),
        organicTraffic: nullableRounded(input.organicTraffic),
        organicKeywords: nullableRounded(input.organicKeywords),
        domainRating: nullableRounded(input.domainRating),
        referringDomains: nullableRounded(input.referringDomains),
        healthScore: nullableRounded(input.healthScore),
      },
    });
  } catch {
    // Non-critical sparkline telemetry must never block primary snapshot persistence.
  }
}
