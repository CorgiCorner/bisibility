import "server-only";

import type { SeoCostWidget } from "@/lib/conversions/surface";
import { readUsageCosts } from "@/lib/cost-items/read";

/** Monthly Usage totals and lifetime cost evidence for the dashboard. */
export async function loadDashboardSeoCost(projectPublicId: string): Promise<SeoCostWidget> {
  try {
    const { canEdit, hasCostHistory, month, tiles } = await readUsageCosts(projectPublicId, {
      includeCostHistory: true,
    });
    return { canEdit, hasCostHistory, kind: "ready", month, tiles };
  } catch {
    return { kind: "error" };
  }
}
