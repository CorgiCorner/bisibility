import type { PublicIdForPrefix } from "@/lib/db/public-id";
import type { SetupVideoRef } from "@/lib/getting-started/video-manifest";

export type SetupStepId =
  | "create_project"
  | "add_keywords"
  | "connect_source"
  | "first_check"
  | "confirm_competitors";

export type CompetitorSuggestionEvidence = {
  kind?: "competitor" | "other" | "platform";
  nonBrandSeenOn?: number;
  bestPosition: number;
  domain: string;
  of: number;
  seenOn: number;
};

export type SetupCta = {
  id: "add_keywords" | "connect_source" | "create_project" | "run_first_check";
};

export type SetupStepState =
  | { family: "done" }
  | { family: "skipped" }
  | { family: "ready" }
  | { cta: SetupCta; family: "action" }
  | {
      accelerate?: SetupCta;
      family: "waiting";
      when: { nextRunAt: Date; timezone: string };
    }
  | { family: "running"; progress: { completed: number; total: number } }
  | {
      family: "blocked";
      reason: "needs_data_source" | "needs_first_check" | "needs_keywords";
      unblockedBy: SetupStepId;
    };

export type SetupContext = {
  completedCheckCount: number;
  completionDetails?: {
    firstKeyword?: string;
    rankingSource?: SetupResultSummary;
    trackedCompetitor?: SetupResultSummary;
  };
  competitorSetupOutcome: "confirmed" | "skipped" | null;
  competitorSuggestions: CompetitorSuggestionEvidence[];
  /** True when a free first-check offer is active above the checklist (no provider needed first). */
  freeFirstCheckAvailable?: boolean;
  inFlightBatch: {
    completed: number;
    rankCheckIds: PublicIdForPrefix<"check">[];
    total: number;
  } | null;
  keywordCount: number;
  keywordIds: PublicIdForPrefix<"kw">[];
  project: {
    exists: boolean;
    name: string | null;
    publicRef: PublicIdForPrefix<"prj"> | null;
  };
  providerExists: boolean;
  schedule: { mode: "manual" } | { mode: "scheduled"; nextRunAt: Date; timezone: string };
};

type SetupResultSummary = { label: string; count: number };
type SetupResultKind = "competitors" | "keywords" | "sources";

export type SetupCompletionResult =
  | {
      label: string;
      additional?: { count: number; kind: SetupResultKind };
    }
  | { completedChecks: number };

function summarizeResult(
  label: string | undefined,
  count: number,
  kind: SetupResultKind,
): SetupCompletionResult | undefined {
  if (!label) return;
  return count > 1 ? { label, additional: { count: count - 1, kind } } : { label };
}

function setupCompletionResult(
  ctx: SetupContext,
  id: SetupStepId,
  state: SetupStepState,
): SetupCompletionResult | undefined {
  if (state.family !== "done") return;
  const details = ctx.completionDetails;
  switch (id) {
    case "create_project":
      return ctx.project.name ? { label: ctx.project.name } : undefined;
    case "connect_source":
      return details?.rankingSource
        ? summarizeResult(details.rankingSource.label, details.rankingSource.count, "sources")
        : undefined;
    case "add_keywords":
      return summarizeResult(details?.firstKeyword, ctx.keywordCount, "keywords");
    case "first_check":
      return { completedChecks: ctx.completedCheckCount };
    case "confirm_competitors":
      return details?.trackedCompetitor
        ? summarizeResult(
            details.trackedCompetitor.label,
            details.trackedCompetitor.count,
            "competitors",
          )
        : undefined;
  }
}

export type StepDefinition = {
  id: SetupStepId;
  videoRef: SetupVideoRef;
  resolve(ctx: SetupContext): SetupStepState;
};

const done = (): SetupStepState => ({ family: "done" });
const action = (id: SetupCta["id"]): SetupStepState => ({
  cta: { id },
  family: "action",
});

function resolveFirstCheck(ctx: SetupContext): SetupStepState {
  if (ctx.completedCheckCount > 0) return done();
  if (!ctx.providerExists) {
    if (ctx.freeFirstCheckAvailable) {
      if (ctx.inFlightBatch) {
        return {
          family: "running",
          progress: { completed: ctx.inFlightBatch.completed, total: ctx.inFlightBatch.total },
        };
      }
      if (ctx.keywordCount === 0) {
        return {
          family: "blocked",
          reason: "needs_keywords",
          unblockedBy: "add_keywords",
        };
      }
      return { family: "ready" };
    }
    return {
      family: "blocked",
      reason: "needs_data_source",
      unblockedBy: "connect_source",
    };
  }
  if (ctx.inFlightBatch) {
    return {
      family: "running",
      progress: { completed: ctx.inFlightBatch.completed, total: ctx.inFlightBatch.total },
    };
  }
  if (ctx.keywordCount === 0) {
    return {
      family: "blocked",
      reason: "needs_keywords",
      unblockedBy: "add_keywords",
    };
  }
  if (ctx.schedule.mode === "manual") return action("run_first_check");
  return {
    accelerate: { id: "run_first_check" },
    family: "waiting",
    when: { nextRunAt: ctx.schedule.nextRunAt, timezone: ctx.schedule.timezone },
  };
}

function resolveCompetitorConfirmation(ctx: SetupContext): SetupStepState {
  if (ctx.completedCheckCount === 0) {
    return {
      family: "blocked",
      reason: "needs_first_check",
      unblockedBy: "first_check",
    };
  }
  if (ctx.competitorSetupOutcome === "confirmed") return done();
  if (ctx.competitorSetupOutcome === "skipped") return { family: "skipped" };
  return { family: "ready" };
}

export const SETUP_STEP_DEFINITIONS = [
  {
    id: "create_project",
    resolve: (ctx) => (ctx.project.exists ? done() : action("create_project")),
    videoRef: "create-project",
  },
  {
    id: "connect_source",
    resolve: (ctx) => (ctx.providerExists ? done() : action("connect_source")),
    videoRef: "connect-source",
  },
  {
    id: "add_keywords",
    resolve: (ctx) => (ctx.keywordCount > 0 ? done() : action("add_keywords")),
    videoRef: "add-keywords",
  },
  {
    id: "first_check",
    resolve: resolveFirstCheck,
    videoRef: "first-check",
  },
  {
    id: "confirm_competitors",
    resolve: resolveCompetitorConfirmation,
    videoRef: "confirm-competitors",
  },
] as const satisfies readonly StepDefinition[];

export type ResolvedSetupStep = {
  definition: StepDefinition;
  state: SetupStepState;
};

export type SetupChecklistStep = {
  definition: Pick<StepDefinition, "id" | "videoRef">;
  result: SetupCompletionResult | undefined;
  state: SetupStepState;
};

export function setupChecklistSteps(
  ctx: SetupContext,
  steps: readonly ResolvedSetupStep[],
): SetupChecklistStep[] {
  return steps.map(({ definition: { id, videoRef }, state }) => ({
    definition: { id, videoRef },
    result: setupCompletionResult(ctx, id, state),
    state,
  }));
}

export function isStepSettled(state: SetupStepState): boolean {
  return state.family === "done" || state.family === "skipped";
}

export function sortChecklistSteps(steps: readonly SetupChecklistStep[]): SetupChecklistStep[] {
  const settled: SetupChecklistStep[] = [];
  const open: SetupChecklistStep[] = [];
  for (const step of steps) {
    if (isStepSettled(step.state)) settled.push(step);
    else open.push(step);
  }
  return [...settled, ...open];
}

export function isSetupComplete(steps: readonly Pick<ResolvedSetupStep, "state">[]): boolean {
  return steps.length > 0 && steps.every(({ state }) => isStepSettled(state));
}

export function resolveSetupProgress(ctx: SetupContext) {
  const omitProviderStep =
    Boolean(ctx.freeFirstCheckAvailable) && !ctx.providerExists && ctx.completedCheckCount === 0;
  const definitions = omitProviderStep
    ? SETUP_STEP_DEFINITIONS.filter((definition) => definition.id !== "connect_source")
    : SETUP_STEP_DEFINITIONS;
  const steps = definitions.map((definition) => ({
    definition,
    state: definition.resolve(ctx),
  }));
  return {
    completed: isSetupComplete(steps),
    doneCount: steps.filter(({ state }) => state.family === "done").length,
    settledCount: steps.filter(({ state }) => isStepSettled(state)).length,
    steps,
    totalCount: steps.length,
  };
}
