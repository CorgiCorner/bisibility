import { WorkflowExecutionAlreadyStartedError, WorkflowIdReusePolicy } from "@temporalio/common";
import {
  continueAsNew,
  executeChild,
  isCancellation,
  log,
  ParentClosePolicy,
  patched,
  proxyActivities,
} from "@temporalio/workflow";
import {
  type AiPageBatchCursor,
  type AiSearchSyncStatus,
  type AiSyncRange,
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
  type SearchInsightsAiSearchType,
  STOP_SURFACES_STATUSES,
} from "../search-insights/sync/ai-sync-contract";
import type {
  listSearchInsightsAiProjectIdsActivity as listProjects,
  SearchInsightsAiSyncActivityInput,
  SearchInsightsAiSyncActivityResult,
  runSearchInsightsAiProjectActivity as syncProject,
  runSearchInsightsAiSyncActivity as syncSurface,
  verifySearchInsightsAiScopeActivity as verifyScope,
} from "./search-insights-ai-activities";
import { searchInsightsAiSyncWorkflowId } from "./search-insights-contract";

type SweepResult = { projectsFailed: number; projectsProcessed: number };
type SweepInput = Partial<SweepResult> & {
  cursor?: string;
  searchType?: SearchInsightsAiSyncActivityInput["searchType"];
};

const { listSearchInsightsAiProjectIdsActivity, verifySearchInsightsAiScopeActivity } =
  proxyActivities<{
    verifySearchInsightsAiScopeActivity: typeof verifyScope;
    listSearchInsightsAiProjectIdsActivity: typeof listProjects;
  }>({
    retry: { maximumAttempts: 3 },
    startToCloseTimeout: "1 minute",
  });

const { runSearchInsightsAiProjectActivity, runSearchInsightsAiSyncActivity } = proxyActivities<{
  runSearchInsightsAiProjectActivity: typeof syncProject;
  runSearchInsightsAiSyncActivity: typeof syncSurface;
}>({
  heartbeatTimeout: "2 minutes",
  retry: {
    backoffCoefficient: 2,
    initialInterval: "10 seconds",
    maximumAttempts: 3,
    maximumInterval: "1 minute",
  },
  startToCloseTimeout: "30 minutes",
});

// Each surface uses the shared Search Console limiter. A small project fan-out keeps
// the sweep moving when one project is slow without flooding that limiter.
const CONCURRENT_PROJECTS = 2;

async function syncProjectSafely(input: Parameters<typeof syncProject>[0]): Promise<number> {
  try {
    await runSearchInsightsAiProjectActivity(input);
    return 0;
  } catch (error) {
    if (isCancellation(error)) throw error;
    log.error("AI Search project sync exhausted retries", { projectId: input.projectId });
    return 1;
  }
}

async function catchUpProjectSafely(input: Parameters<typeof syncProject>[0]): Promise<number> {
  try {
    const result = await executeChild(searchInsightsAiSyncWorkflow, {
      args: [input],
      parentClosePolicy: ParentClosePolicy.ABANDON,
      workflowId: searchInsightsAiSyncWorkflowId(input.projectId),
      workflowIdReusePolicy: WorkflowIdReusePolicy.ALLOW_DUPLICATE,
    });
    if ("status" in result && result.status !== "failed") return 0;
  } catch (error) {
    if (isCancellation(error)) throw error;
    if (error instanceof WorkflowExecutionAlreadyStartedError) return 0;
  }
  log.error("AI Search project catch-up failed", { projectId: input.projectId });
  return 1;
}

type CatchUpProgress = {
  daysProcessed: number;
  previous?: AiPageBatchCursor;
  stalledBatches: number;
  pending: readonly SearchInsightsAiSearchType[];
  scope?: AiSyncRange;
  scopeChanges: number;
};

type ProjectInput = Omit<SearchInsightsAiSyncActivityInput, "catchUp"> & {
  progress?: CatchUpProgress;
};
type ProjectResult = Pick<
  SearchInsightsAiSyncActivityResult,
  "daysProcessed" | "projectId" | "status"
> &
  Pick<ProjectInput, "searchType">;

const BATCHES_PER_RUN = 5;
const MAX_STALLED_BATCHES = 3;
const MAX_SCOPE_CHANGES = 3;

function reducedBacklog(previous: AiPageBatchCursor, next: AiPageBatchCursor) {
  return (
    previous.property === next.property &&
    previous.start === next.start &&
    previous.end === next.end &&
    next.remainingDays < previous.remainingDays
  );
}

async function catchUpProject(input: ProjectInput): Promise<ProjectResult> {
  const { projectId, searchType, maxDaysPerRun } = input;
  const surfaces = searchType ? [searchType] : SEARCH_INSIGHTS_AI_SEARCH_TYPES;
  let { daysProcessed, previous, stalledBatches, pending, scope, scopeChanges } =
    input.progress ?? {
      daysProcessed: 0,
      stalledBatches: 0,
      pending: surfaces,
      scopeChanges: 0,
    };
  const result = (status: AiSearchSyncStatus) => ({
    projectId,
    ...(searchType && { searchType }),
    daysProcessed,
    status,
  });
  for (let batches = 1; pending.length; batches++) {
    const current = pending[0];
    const batch = await runSearchInsightsAiSyncActivity({
      projectId,
      searchType: current,
      ...(maxDaysPerRun !== undefined && { maxDaysPerRun }),
      catchUp: previous ?? true,
    });
    daysProcessed += batch.daysProcessed;
    if (batch.status === "failed" || STOP_SURFACES_STATUSES.has(batch.status)) {
      return result(batch.status);
    }
    const next = batch.nextBatch;
    const covered = batch.scope ?? next;
    if (covered && scope && (covered.property !== scope.property || covered.start < scope.start)) {
      if (++scopeChanges >= MAX_SCOPE_CHANGES) return result("failed");
      // Keep this batch and revisit each other surface under the replacement scope.
      pending = [current, ...surfaces.filter((surface) => surface !== current)];
      stalledBatches = 0;
    } else if (next && previous && !reducedBacklog(previous, next)) {
      stalledBatches++;
      if (stalledBatches >= MAX_STALLED_BATCHES) return result("failed");
    }
    if (covered) scope = covered;
    previous = next;
    if (!next) {
      pending = pending.slice(1);
      stalledBatches = 0;
    }
    if (!pending.length && scope) {
      const verified = await verifySearchInsightsAiScopeActivity({ projectId, scope });
      if (verified === "changed") {
        if (++scopeChanges >= MAX_SCOPE_CHANGES) return result("failed");
        // The last batch belongs to the previous scope; every surface needs verification again.
        pending = surfaces;
        scope = undefined;
      } else if (verified !== "current") {
        return result(verified);
      }
    }
    if (batches === BATCHES_PER_RUN && pending.length) {
      return continueAsNew<typeof searchInsightsAiSyncWorkflow>({
        ...input,
        progress: { daysProcessed, previous, stalledBatches, pending, scope, scopeChanges },
      });
    }
  }
  return result(daysProcessed > 0 ? "synced" : "no_new_days");
}

export async function searchInsightsAiSyncWorkflow(
  input: ProjectInput | SweepInput = {},
): Promise<ProjectResult | SweepResult> {
  if ("projectId" in input) {
    if (patched("search-insights-ai-project-catch-up-v1")) return catchUpProject(input);
    return runSearchInsightsAiSyncActivity(input);
  }

  const sync = patched("search-insights-ai-sweep-catch-up-v1")
    ? catchUpProjectSafely
    : syncProjectSafely;
  const { nextCursor, projectIds } = await listSearchInsightsAiProjectIdsActivity(
    input.cursor ?? null,
  );
  const pendingProjects = projectIds.values();
  const failureCounts = await Promise.all(
    Array.from({ length: Math.min(CONCURRENT_PROJECTS, projectIds.length) }, async () => {
      let failures = 0;
      for (const projectId of pendingProjects) {
        failures += await sync({
          projectId,
          ...(input.searchType && { searchType: input.searchType }),
        });
      }
      return failures;
    }),
  );

  const result = {
    projectsFailed: failureCounts.reduce(
      (total, failed) => total + failed,
      input.projectsFailed ?? 0,
    ),
    projectsProcessed: (input.projectsProcessed ?? 0) + projectIds.length,
  };
  if (nextCursor) {
    return continueAsNew<typeof searchInsightsAiSyncWorkflow>({
      ...input,
      ...result,
      cursor: nextCursor,
    });
  }
  return result;
}
