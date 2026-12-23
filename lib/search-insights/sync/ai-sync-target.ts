import "server-only";

import { prisma } from "@/lib/db/prisma";
import { activationRefusalOf } from "@/lib/operations/access-error";
import { assertRequestAccess } from "@/lib/operations/access-extension";
import { isProjectSyncPaused } from "@/lib/schedules/sync-pauses";
import { GSC_GEN_AI_HISTORY_START, RETENTION_MONTHS } from "@/lib/search-insights/constants";
import { dateKey, monthsBefore } from "@/lib/search-insights/dates";
import type { AiSyncRange } from "./ai-sync-contract";
import { resolveSearchInsightsConnection, SEARCH_INSIGHTS_SOURCE } from "./credentials";

export function sharedImportPause(reason: string | null | undefined) {
  // AI shares OAuth and quota with Performance. A generic Performance error can be specific
  // to its import or queries, so it leaves the independent AI sync eligible.
  switch (reason) {
    case "user":
      return "user_paused";
    case "rate_limited":
    case "needs_reauth":
      return reason;
    default:
      return null;
  }
}

export function aiSyncHistoryStart(end: string, earliestTargetDate: Date | null) {
  const raw = earliestTargetDate
    ? dateKey(earliestTargetDate)
    : monthsBefore(end, RETENTION_MONTHS);
  return raw < GSC_GEN_AI_HISTORY_START ? GSC_GEN_AI_HISTORY_START : raw;
}

export async function readAiSyncTarget(projectId: string) {
  const connection = await resolveSearchInsightsConnection(projectId);
  if (!connection) {
    return { status: "not_connected" } as const;
  }
  if (await isProjectSyncPaused(projectId, "search_console_import")) {
    return { status: "user_paused" } as const;
  }

  const property = connection.property;
  const importWhere = {
    projectId_property_source: {
      projectId,
      property,
      source: SEARCH_INSIGHTS_SOURCE,
    },
  };
  const gscImport = await prisma.searchAnalyticsImport.findUnique({
    select: { earliestTargetDate: true, pausedReason: true },
    where: importWhere,
  });
  const importPause = sharedImportPause(gscImport?.pausedReason);
  if (importPause) {
    return { status: importPause } as const;
  }

  return {
    connection,
    earliestTargetDate: gscImport?.earliestTargetDate ?? null,
    importWhere,
    status: "ready",
  } as const;
}

export async function verifyAiSyncScope(input: { projectId: string; scope: AiSyncRange }) {
  const refused = await activationRefusalOf(
    assertRequestAccess(input.projectId, { dataSource: "gsc" }),
  );
  if (refused) return refused.reason;
  const target = await readAiSyncTarget(input.projectId);
  if (target.status !== "ready") return target.status;
  const { scope } = input;
  const start = aiSyncHistoryStart(scope.end, target.earliestTargetDate);
  return target.connection.property !== scope.property || start < scope.start
    ? "changed"
    : "current";
}
