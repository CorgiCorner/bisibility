import { describe, expect, it } from "vitest";
import {
  isSetupComplete,
  resolveSetupProgress,
  SETUP_STEP_DEFINITIONS,
  type SetupContext,
  setupChecklistSteps,
  sortChecklistSteps,
} from "./setup-steps";

const scheduledAt = new Date("2026-09-01T06:00:00.000Z");

function context(overrides: Partial<SetupContext> = {}): SetupContext {
  return {
    completedCheckCount: 0,
    competitorSetupOutcome: null,
    competitorSuggestions: [],
    inFlightBatch: null,
    keywordCount: 0,
    keywordIds: [],
    project: {
      exists: true,
      name: "Example project",
      publicRef: "prj_abcdefghijklmnopqrstuvwx",
    },
    providerExists: false,
    schedule: { mode: "manual" },
    ...overrides,
  };
}

function stateFor(id: (typeof SETUP_STEP_DEFINITIONS)[number]["id"], ctx: SetupContext) {
  const step = SETUP_STEP_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!step) throw new Error(`Missing setup step ${id}.`);
  return step.resolve(ctx);
}

describe("setup step definitions", () => {
  it("keeps five stable ids, display order, and video references", () => {
    expect(SETUP_STEP_DEFINITIONS.map(({ id, videoRef }) => ({ id, videoRef }))).toEqual([
      { id: "create_project", videoRef: "create-project" },
      { id: "connect_source", videoRef: "connect-source" },
      { id: "add_keywords", videoRef: "add-keywords" },
      { id: "first_check", videoRef: "first-check" },
      {
        id: "confirm_competitors",
        videoRef: "confirm-competitors",
      },
    ]);
  });

  it("resolves create_project from explicit project existence", () => {
    expect(stateFor("create_project", context())).toEqual({ family: "done" });
    expect(
      stateFor(
        "create_project",
        context({ project: { exists: false, name: null, publicRef: null } }),
      ),
    ).toEqual({
      cta: { id: "create_project" },
      family: "action",
    });
  });

  it("resolves add_keywords from the authoritative count", () => {
    expect(stateFor("add_keywords", context({ keywordCount: 1 }))).toEqual({ family: "done" });
    expect(stateFor("add_keywords", context())).toEqual({
      cta: { id: "add_keywords" },
      family: "action",
    });
  });

  it("resolves connect_source from a connected provider", () => {
    expect(stateFor("connect_source", context({ providerExists: true }))).toEqual({
      family: "done",
    });
    expect(stateFor("connect_source", context())).toEqual({
      cta: { id: "connect_source" },
      family: "action",
    });
  });

  it("marks first_check done after the first completed check", () => {
    expect(stateFor("first_check", context({ completedCheckCount: 1 }))).toEqual({
      family: "done",
    });
  });

  it("lets completed first_check beat an in-flight batch and schedule", () => {
    expect(
      stateFor(
        "first_check",
        context({
          completedCheckCount: 1,
          inFlightBatch: {
            completed: 2,
            rankCheckIds: ["check_abcdefghijklmnopqrstuvwx"],
            total: 5,
          },
          providerExists: true,
          schedule: { mode: "scheduled", nextRunAt: scheduledAt, timezone: "Europe/Warsaw" },
        }),
      ),
    ).toEqual({ family: "done" });
  });

  it("blocks first_check without a provider before considering batch or schedule", () => {
    expect(
      stateFor(
        "first_check",
        context({
          inFlightBatch: { completed: 0, rankCheckIds: [], total: 4 },
          schedule: { mode: "scheduled", nextRunAt: scheduledAt, timezone: "UTC" },
        }),
      ),
    ).toEqual({
      family: "blocked",
      reason: "needs_data_source",
      unblockedBy: "connect_source",
    });
  });

  it("reports canonical in-flight progress before schedule state", () => {
    expect(
      stateFor(
        "first_check",
        context({
          inFlightBatch: {
            completed: 2,
            rankCheckIds: ["check_abcdefghijklmnopqrstuvwx"],
            total: 5,
          },
          providerExists: true,
          schedule: { mode: "scheduled", nextRunAt: scheduledAt, timezone: "UTC" },
        }),
      ),
    ).toEqual({ family: "running", progress: { completed: 2, total: 5 } });
  });

  it("keeps an active zero-task batch running", () => {
    expect(
      stateFor(
        "first_check",
        context({
          inFlightBatch: { completed: 0, rankCheckIds: [], total: 0 },
          providerExists: true,
        }),
      ),
    ).toEqual({ family: "running", progress: { completed: 0, total: 0 } });
  });

  it("blocks a first check until keywords exist", () => {
    expect(stateFor("first_check", context({ providerExists: true }))).toEqual({
      family: "blocked",
      reason: "needs_keywords",
      unblockedBy: "add_keywords",
    });
  });

  it("offers a manual first check action", () => {
    expect(stateFor("first_check", context({ keywordCount: 1, providerExists: true }))).toEqual({
      cta: { id: "run_first_check" },
      family: "action",
    });
  });

  it("waits for a scheduled run with typed time data and an accelerator", () => {
    expect(
      stateFor(
        "first_check",
        context({
          keywordCount: 1,
          providerExists: true,
          schedule: { mode: "scheduled", nextRunAt: scheduledAt, timezone: "Europe/Warsaw" },
        }),
      ),
    ).toEqual({
      accelerate: { id: "run_first_check" },
      family: "waiting",
      when: { nextRunAt: scheduledAt, timezone: "Europe/Warsaw" },
    });
  });

  it("blocks competitor confirmation before the first completed check", () => {
    expect(stateFor("confirm_competitors", context())).toEqual({
      family: "blocked",
      reason: "needs_first_check",
      unblockedBy: "first_check",
    });
  });

  it("keeps competitor confirmation ready after the first completed check without an outcome", () => {
    expect(stateFor("confirm_competitors", context({ completedCheckCount: 1 }))).toEqual({
      family: "ready",
    });
  });

  it("resolves persisted competitor outcomes as settled states", () => {
    expect(
      stateFor(
        "confirm_competitors",
        context({ completedCheckCount: 1, competitorSetupOutcome: "confirmed" }),
      ),
    ).toEqual({ family: "done" });
    expect(
      stateFor(
        "confirm_competitors",
        context({ completedCheckCount: 1, competitorSetupOutcome: "skipped" }),
      ),
    ).toEqual({ family: "skipped" });
  });

  it("keeps an unresolved competitor choice outside completed progress", () => {
    const progress = resolveSetupProgress(
      context({ completedCheckCount: 1, keywordCount: 3, providerExists: true }),
    );
    expect(progress.doneCount).toBe(4);
    expect(progress.settledCount).toBe(4);
    expect(progress.completed).toBe(false);
    expect(progress.steps).toHaveLength(5);
  });

  it("treats four existing steps and skipped competitors as setup complete", () => {
    const progress = resolveSetupProgress(
      context({
        completedCheckCount: 1,
        competitorSetupOutcome: "skipped",
        keywordCount: 3,
        providerExists: true,
      }),
    );
    expect(progress.completed).toBe(true);
    expect(progress.settledCount).toBe(5);
    expect(progress.totalCount).toBe(5);
  });

  it("treats four done and one skipped as completed", () => {
    const steps = [
      { state: { family: "done" as const } },
      { state: { family: "done" as const } },
      { state: { family: "done" as const } },
      { state: { family: "done" as const } },
      { state: { family: "skipped" as const } },
    ];
    expect(isSetupComplete(steps)).toBe(true);
    expect(
      isSetupComplete([
        ...steps.slice(0, 4),
        { state: { family: "blocked", reason: "needs_first_check", unblockedBy: "first_check" } },
      ]),
    ).toBe(false);
  });

  it("keeps authored user-visible strings free of U+2014", () => {
    const contexts = [
      context({ project: { exists: false, name: null, publicRef: null } }),
      context(),
      context({ providerExists: true }),
      context({
        providerExists: true,
        schedule: { mode: "scheduled", nextRunAt: scheduledAt, timezone: "UTC" },
      }),
    ];
    const authored = [
      ...SETUP_STEP_DEFINITIONS.flatMap((step) => [step.id, step.videoRef]),
      ...contexts.flatMap((ctx) =>
        resolveSetupProgress(ctx).steps.flatMap(({ state }) => JSON.stringify(state)),
      ),
    ].join(" ");
    expect(authored).not.toContain("\u2014");
  });

  it("omits connect_source and unblocks first_check when freeFirstCheckAvailable is active", () => {
    const progress = resolveSetupProgress(
      context({
        freeFirstCheckAvailable: true,
        keywordCount: 10,
        providerExists: false,
      }),
    );

    expect(progress.steps.map((step) => step.definition.id)).toEqual([
      "create_project",
      "add_keywords",
      "first_check",
      "confirm_competitors",
    ]);
    expect(progress.steps.find((step) => step.definition.id === "first_check")?.state).toEqual({
      family: "ready",
    });
    expect(progress.totalCount).toBe(4);
  });

  it("requires keywords before ready when freeFirstCheckAvailable is active with zero keywords", () => {
    const progress = resolveSetupProgress(
      context({
        freeFirstCheckAvailable: true,
        keywordCount: 0,
        providerExists: false,
      }),
    );

    expect(progress.steps.find((step) => step.definition.id === "first_check")?.state).toEqual({
      family: "blocked",
      reason: "needs_keywords",
      unblockedBy: "add_keywords",
    });
  });

  it("sorts settled steps before incomplete steps while keeping canonical order in each group", () => {
    const ctx = context({
      completedCheckCount: 84,
      competitorSetupOutcome: null,
      keywordCount: 42,
      providerExists: false,
    });
    const raw = setupChecklistSteps(ctx, resolveSetupProgress(ctx).steps);
    const sorted = sortChecklistSteps(raw);

    expect(sorted.map((step) => step.definition.id)).toEqual([
      "create_project",
      "add_keywords",
      "first_check",
      "connect_source",
      "confirm_competitors",
    ]);
  });

  it("treats skipped steps as settled in sortChecklistSteps", () => {
    const ctx = context({
      completedCheckCount: 1,
      competitorSetupOutcome: "skipped",
      keywordCount: 0,
      providerExists: false,
    });
    const raw = setupChecklistSteps(ctx, resolveSetupProgress(ctx).steps);
    const sorted = sortChecklistSteps(raw);

    expect(sorted.map((step) => step.definition.id)).toEqual([
      "create_project",
      "first_check",
      "confirm_competitors",
      "connect_source",
      "add_keywords",
    ]);
  });
});
