import { SessionSpendProvider } from "@/components/cost-estimate/SessionSpendProvider";
import { keywordRows } from "@/components/keywords/keywords-fixtures";
import { renderWithGettingStartedMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { SetupContext, SetupCta } from "@/lib/getting-started/setup-steps";
import { routerMock } from "@/tests/next-navigation";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GettingStartedFirstCheckController } from "./GettingStartedFirstCheckController";

const firstCheckPreflight = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/components/rank-runs/useRunPreflight", () => ({
  manualPreflightDepth: () => 20,
  useRunPreflight: () => ({ request: firstCheckPreflight.request, dialog: null, opening: false }),
}));

const CHECK_ID = "check_abcdefghijklmnopqrstuvwx" as const;
const PROJECT_REF = "prj_abcdefghijklmnopqrstuvwx" as const;
const KEYWORD_IDS = ["kw_abcdefghijklmnopqrstuvwx", "kw_bcdefghijklmnopqrstuvwxy"] as const;

vi.mock("@/components/getting-started/GettingStartedChecklist", () => ({
  GettingStartedChecklist: ({
    context,
    onCta,
  }: {
    context: SetupContext;
    onCta: (cta: SetupCta) => void;
  }) => (
    <div>
      <button onClick={() => onCta({ id: "add_keywords" })} type="button">
        Add keywords
      </button>
      <button onClick={() => onCta({ id: "create_project" })} type="button">
        Create project
      </button>
      <button onClick={() => onCta({ id: "run_first_check" })} type="button">
        Run first check
      </button>
      <button onClick={() => onCta({ id: "run_first_check" })} type="button">
        Run it now instead
      </button>
      <output aria-label="checklist progress">
        {context.inFlightBatch
          ? `${context.inFlightBatch.completed} of ${context.inFlightBatch.total}`
          : "idle"}
      </output>
      <output aria-label="competitor suggestion evidence">
        {context.competitorSuggestions
          .map(
            (suggestion) =>
              `seen on ${suggestion.seenOn} of ${suggestion.of} keywords / best #${suggestion.bestPosition}`,
          )
          .join(", ")}
      </output>
    </div>
  ),
}));

const statusMocks = vi.hoisted(() => ({ getRankCheckStatuses: vi.fn() }));
const competitorActionMocks = vi.hoisted(() => ({
  addManualCompetitor: vi.fn(),
  confirmSuggestedCompetitor: vi.fn(),
  dismissCompetitorSuggestion: vi.fn(),
  skipCompetitorSetup: vi.fn(),
}));
vi.mock("@/lib/actions/rank-check-status", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/rank-check-status")>()),
  getRankCheckStatuses: statusMocks.getRankCheckStatuses,
}));
vi.mock("@/lib/actions/competitor-set", () => competitorActionMocks);

function context(inFlightBatch: SetupContext["inFlightBatch"] = null): SetupContext {
  return {
    completedCheckCount: 0,
    competitorSetupOutcome: null,
    competitorSuggestions: [],
    inFlightBatch,
    keywordCount: 2,
    keywordIds: [...KEYWORD_IDS],
    project: { exists: true, name: "Example", publicRef: PROJECT_REF },
    providerExists: true,
    schedule: { mode: "manual" },
  };
}

function wrapper({ children }: Readonly<{ children: ReactNode }>) {
  return <SessionSpendProvider>{children}</SessionSpendProvider>;
}

function setup(overrides: Partial<ComponentProps<typeof GettingStartedFirstCheckController>> = {}) {
  const runCheckNowAction = vi.fn().mockResolvedValue({ ok: true, status: "completed" });
  const rows = keywordRows.slice(0, 2).map((row, index) => ({ ...row, id: KEYWORD_IDS[index] }));
  render(
    <GettingStartedFirstCheckController
      context={context()}
      now={new Date("2026-08-30T17:00:00.000Z")}
      providerRate={{ overrideCents: 1, providerId: "dataforseo" }}
      rows={rows as never}
      runCheckNowAction={runCheckNowAction}
      {...overrides}
    />,
    { wrapper },
  );
  return { runCheckNowAction, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe("GettingStartedFirstCheckController", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    statusMocks.getRankCheckStatuses.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it.each(["Run first check", "Run it now instead"])(
    "opens the existing confirmation modal from %s without firing a run",
    async (label) => {
      const { runCheckNowAction, user } = setup();
      await user.click(screen.getByRole("button", { name: label }));
      expect(firstCheckPreflight.request).toHaveBeenLastCalledWith(
        expect.objectContaining({
          depth: 20,
          spec: { kind: "selected", keywordIds: [...KEYWORD_IDS], v: 1 },
        }),
      );
      expect(runCheckNowAction).not.toHaveBeenCalled();
    },
  );

  it("updates persisted running progress through the shared rank-check batch poll hook", async () => {
    statusMocks.getRankCheckStatuses.mockResolvedValue([
      {
        error: null,
        errorCode: null,
        finishedAt: "2026-08-30T17:01:00.000Z",
        position: 3,
        rankCheckId: CHECK_ID,
        requestedDepth: 20,
        status: "completed",
      },
    ]);
    setup({ context: context({ completed: 1, rankCheckIds: [CHECK_ID], total: 2 }) });
    expect(screen.getByLabelText("checklist progress")).toHaveTextContent("1 of 2");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(statusMocks.getRankCheckStatuses).toHaveBeenCalledWith({
      projectId: PROJECT_REF,
      rankCheckIds: [CHECK_ID],
    });
    expect(screen.getByLabelText("checklist progress")).toHaveTextContent("2 of 2");
  });

  it("passes server-supplied competitor evidence through the controller boundary", () => {
    setup({
      context: {
        ...context(),
        completedCheckCount: 1,
        competitorSuggestions: [
          { bestPosition: 3, domain: "first.example.org", of: 12, seenOn: 9 },
        ],
      },
    });

    expect(screen.getByLabelText("competitor suggestion evidence")).toHaveTextContent(
      "seen on 9 of 12 keywords / best #3",
    );
  });
  it("adopts a batch that appears after the controller mounts", async () => {
    statusMocks.getRankCheckStatuses.mockResolvedValue([]);
    const rows = keywordRows.slice(0, 2).map((row, index) => ({ ...row, id: KEYWORD_IDS[index] }));
    const props = {
      context: context(),
      now: new Date("2026-08-30T17:00:00.000Z"),
      providerRate: { overrideCents: 1, providerId: null },
      rows: rows as never,
      runCheckNowAction: vi.fn().mockResolvedValue({ ok: true, status: "completed" }),
    };
    const view = render(<GettingStartedFirstCheckController {...props} />, { wrapper });
    expect(screen.getByLabelText("checklist progress")).toHaveTextContent("idle");

    view.rerender(
      <GettingStartedFirstCheckController
        {...props}
        context={context({ completed: 1, rankCheckIds: [CHECK_ID], total: 2 })}
      />,
    );

    expect(screen.getByLabelText("checklist progress")).toHaveTextContent("1 of 2");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(statusMocks.getRankCheckStatuses).toHaveBeenCalledWith({
      projectId: PROJECT_REF,
      rankCheckIds: [CHECK_ID],
    });
  });

  it("suppresses the ordinary run_first_check preflight flow when hideOrdinaryRunCta is true", async () => {
    firstCheckPreflight.request.mockClear();
    const { runCheckNowAction, user } = setup({ hideOrdinaryRunCta: true });
    await user.click(screen.getByRole("button", { name: "Run first check" }));
    expect(firstCheckPreflight.request).not.toHaveBeenCalled();
    expect(runCheckNowAction).not.toHaveBeenCalled();
  });

  it("carries returnTo=getting-started when routing to add keywords and uses /onboarding fallback", async () => {
    routerMock.push.mockClear();
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Add keywords" }));
    expect(routerMock.push).toHaveBeenCalledWith(
      `/app/${PROJECT_REF}/rank-tracker?add=1&returnTo=getting-started`,
    );
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(routerMock.push).toHaveBeenCalledWith("/onboarding");
  });
});
