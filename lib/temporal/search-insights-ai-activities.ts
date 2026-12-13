import "server-only";

import { prisma } from "../db/prisma";
import { providerChainWhere } from "../rank-check/provider-chain-order";
import {
  type AiSearchSyncResult,
  runAiSearchSyncForProject,
  runAiSearchSyncForProjectSurfaces,
} from "../search-insights/sync/ai-sync";
import type {
  AiPageBatchCursor,
  SearchInsightsAiSearchType,
} from "../search-insights/sync/ai-sync-contract";
import { SEARCH_INSIGHTS_SOURCE } from "../search-insights/sync/credentials";
import { heartbeatingActivity } from "./heartbeating-activity";

export { verifyAiSyncScope as verifySearchInsightsAiScopeActivity } from "../search-insights/sync/ai-sync-target";

const HEARTBEAT_MS = 20_000;
const PROJECT_BATCH_SIZE = 20;

export type SearchInsightsAiSyncActivityInput = {
  catchUp?: true | AiPageBatchCursor;
  maxDaysPerRun?: number;
  projectId: string;
  searchType?: SearchInsightsAiSearchType;
};

export type SearchInsightsAiSyncActivityResult = AiSearchSyncResult;

export async function listSearchInsightsAiProjectIdsActivity(cursor: string | null) {
  const projects = await prisma.project.findMany({
    orderBy: { id: "asc" },
    select: { id: true },
    take: PROJECT_BATCH_SIZE + 1,
    where: {
      ...(cursor === null ? {} : { id: { gt: cursor } }),
      providerConnections: {
        some: { ...providerChainWhere("analytics"), provider: SEARCH_INSIGHTS_SOURCE },
      },
    },
  });
  const projectIds = projects.slice(0, PROJECT_BATCH_SIZE).map(({ id }) => id);
  return {
    nextCursor: projects.length > PROJECT_BATCH_SIZE ? (projectIds.at(-1) ?? null) : null,
    projectIds,
  };
}

export async function runSearchInsightsAiSyncActivity(
  input: SearchInsightsAiSyncActivityInput,
): Promise<SearchInsightsAiSyncActivityResult> {
  return heartbeatingActivity(
    {
      details: { phase: "ai-sync", projectId: input.projectId },
      heartbeatMs: HEARTBEAT_MS,
    },
    (signal) => runAiSearchSyncForProject({ ...input, analyticsTrigger: "scheduled", signal }),
  );
}

export async function runSearchInsightsAiProjectActivity(
  input: Pick<SearchInsightsAiSyncActivityInput, "projectId" | "searchType">,
): Promise<void> {
  return heartbeatingActivity(
    {
      details: { phase: "ai-sync", projectId: input.projectId },
      heartbeatMs: HEARTBEAT_MS,
    },
    (signal) =>
      runAiSearchSyncForProjectSurfaces({ ...input, analyticsTrigger: "scheduled", signal }),
  );
}
