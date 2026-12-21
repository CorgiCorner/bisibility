import { EvidenceRunsPage } from "@/components/checks/runs/EvidenceRunsPage";
import {
  ProjectRunsContent,
  ProjectRunsLoadError,
} from "@/components/project-runs/ProjectRunsContent";
import { ProjectRunsFeatureBoundary } from "@/components/project-runs/ProjectRunsFeatureBoundary";
import {
  deleteProjectRun,
  runPlannedProjectRunNow,
  skipPlannedProjectRun,
} from "@/components/project-runs/project-runs-actions";
import { PageContent } from "@/components/shell/PageContent";
import { getProjectRole } from "@/lib/auth/authorize";
import { canProjectAction } from "@/lib/auth/capabilities";
import { isProjectReadOnly } from "@/lib/deployment/project-write-mode";
import { redactOpsText } from "@/lib/ops/redact-text";
import { requireReadableProject, resolveProjectAccess } from "@/lib/queries/_auth";
import { hasEnabledKeywordSchedule } from "@/lib/queries/check-schedule-planning";
import { readOperationSnapshot } from "@/lib/rank-check/runs/snapshot";
import { projectRunsPath } from "@/lib/routing/project-runs-path";
import { ProjectRunsCursorError } from "@/lib/runs/cursor";
import { type ProjectRunsQuery, parseProjectRunsQuery } from "@/lib/runs/filters";
import { listProjectRuns } from "@/lib/runs/project-runs-query";
import { schedulePlanningMinutes } from "@/lib/schedules/planning-visibility";
import { redirect, unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

type SearchParamValue = string | string[] | undefined;

type RunsPageProps = {
  params: Promise<{ project: string }>;
  searchParams: Promise<Record<string, SearchParamValue>>;
};

type RunsLoadStage = "listProjectRuns" | "readOperationSnapshot" | "hasEnabledKeywordSchedule";

class RunsLoadStageError extends Error {
  readonly stage: RunsLoadStage;
  readonly cause: unknown;

  constructor(stage: RunsLoadStage, cause: unknown) {
    super(`Project runs load failed at ${stage}`);
    this.name = "RunsLoadStageError";
    this.stage = stage;
    this.cause = cause;
  }
}

function tagRunsLoad<T>(stage: RunsLoadStage, promise: Promise<T>): Promise<T> {
  return promise.catch((cause: unknown) => {
    unstable_rethrow(cause);
    throw new RunsLoadStageError(stage, cause);
  });
}

function readErrorCode(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("code" in value)) {
    return undefined;
  }
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function readDatabaseCode(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("meta" in value)) {
    return undefined;
  }
  const meta = (value as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null || !("code" in meta)) {
    return undefined;
  }
  const code = (meta as { code?: unknown }).code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}

function logProjectRunsLoadError(
  error: unknown,
  context: {
    projectRef: string;
    query: ProjectRunsQuery;
    stage: RunsLoadStage | "unknown";
  },
) {
  const stack =
    error instanceof Error && error.stack
      ? redactOpsText(error.stack.split("\n").slice(0, 8).join("\n"), 800)
      : undefined;
  console.error("[project-runs] Failed to load project runs", {
    databaseCode: readDatabaseCode(error),
    errorCode: readErrorCode(error),
    errorName: error instanceof Error ? error.name : typeof error,
    hasCursor: Boolean(context.query.cursor),
    message: redactOpsText(error, 500),
    projectRef: context.projectRef,
    source: context.query.source,
    stage: context.stage,
    status: context.query.status,
    view: context.query.view,
    ...(stack ? { stack } : {}),
  });
}

function toUrlSearchParams(input: Record<string, SearchParamValue>) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    for (const entry of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      result.append(key, entry);
    }
  }
  return result;
}

export default async function RunsPage({ params, searchParams }: Readonly<RunsPageProps>) {
  const [{ project }, rawSearchParams] = await Promise.all([params, searchParams]);
  const access = await resolveProjectAccess(project);
  if (
    rawSearchParams.view === "checks" ||
    rawSearchParams.from !== undefined ||
    rawSearchParams.to !== undefined ||
    rawSearchParams.trigger === "programmatic"
  )
    return (
      <EvidenceRunsPage projectRef={access.publicId} search={toUrlSearchParams(rawSearchParams)} />
    );
  let query: ProjectRunsQuery;
  try {
    query = parseProjectRunsQuery(toUrlSearchParams(rawSearchParams));
  } catch (error) {
    return (
      <ProjectRunsFeatureBoundary>
        <PageContent>
          <ProjectRunsLoadError projectRef={access.publicId} stale={error instanceof ZodError} />
        </PageContent>
      </ProjectRunsFeatureBoundary>
    );
  }

  if (query.view === "planned" && query.status !== "all") {
    redirect(projectRunsPath(access.publicId, { ...query, cursor: null, status: "all" }));
  }

  const readable = await requireReadableProject(access.publicId);
  const canMutate =
    canProjectAction(getProjectRole(readable.actor, readable.project.id), "update", "keyword") &&
    !isProjectReadOnly(readable.project.writeMode);
  try {
    const [page, operations, hasSchedule] = await Promise.all([
      tagRunsLoad(
        "listProjectRuns",
        listProjectRuns(
          { id: access.projectId, name: readable.project.name, publicId: access.publicId },
          query,
        ),
      ),
      tagRunsLoad("readOperationSnapshot", readOperationSnapshot(access.projectId)),
      tagRunsLoad("hasEnabledKeywordSchedule", hasEnabledKeywordSchedule(access.projectId)),
    ]);
    return (
      <ProjectRunsFeatureBoundary>
        <PageContent>
          <ProjectRunsContent
            canMutate={canMutate}
            canDelete={
              canMutate &&
              canProjectAction(
                getProjectRole(readable.actor, readable.project.id),
                "delete",
                "keyword",
              )
            }
            deleteAction={deleteProjectRun}
            operations={operations}
            hasEnabledKeywordSchedule={hasSchedule}
            schedulePlanningMinutes={schedulePlanningMinutes()}
            page={page}
            projectRef={access.publicId}
            query={query}
            runNowAction={runPlannedProjectRunNow}
            skipAction={skipPlannedProjectRun}
            readAt={new Date().toISOString()}
          />
        </PageContent>
      </ProjectRunsFeatureBoundary>
    );
  } catch (error) {
    unstable_rethrow(error);
    const stage = error instanceof RunsLoadStageError ? error.stage : "unknown";
    const cause = error instanceof RunsLoadStageError ? error.cause : error;
    const stale = cause instanceof ProjectRunsCursorError;
    if (!stale) {
      logProjectRunsLoadError(cause, { projectRef: access.publicId, query, stage });
    }
    return (
      <ProjectRunsFeatureBoundary>
        <PageContent>
          <ProjectRunsLoadError projectRef={access.publicId} query={query} stale={stale} />
        </PageContent>
      </ProjectRunsFeatureBoundary>
    );
  }
}
