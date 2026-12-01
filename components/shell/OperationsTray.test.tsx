import { quietChipVariants } from "@/components/ui/quiet-chip-styles";
import { renderWithShellMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { OperationSnapshot } from "@/lib/rank-check/runs/contract";
import { AppRealtimeContext, type AppRealtimeValue } from "@/lib/realtime/useAppRealtime";
import { projectRunRankCheckPath, projectRunsPath } from "@/lib/routing/project-runs-path";
import { UI_RADIUS_ROLES } from "@/lib/ui/design-role-tokens";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OperationsTray,
  operationPresentationFor,
  operationsTrayPaperStyle,
  operationsTrayPillClassName,
  operationsTrayPopoverOrigins,
} from "./OperationsTray";

const actions = vi.hoisted(() => ({
  pause: vi.fn(),
  resume: vi.fn(),
  retry: vi.fn(),
}));

vi.mock("@/lib/actions/search-insights", () => ({
  pauseSearchInsightsImport: actions.pause,
  resumeSearchInsightsImport: actions.resume,
  retrySearchInsightsImport: actions.retry,
}));

const rankCheck: OperationSnapshot = {
  blockedReason: null,
  costCents: 0,
  counts: {
    cancelled: 0,
    completed: 126,
    deferred: 0,
    failed: 2,
    requested: 700,
    skipped: 0,
    total: 700,
  },
  estimatedCostCents: 0,
  etaSeconds: 240,
  finishedAt: null,
  id: "rcr_abcdefghijklmnopqrstuvwx",
  keywordCount: 350,
  kind: "rank_check",
  outcome: null,
  parentRunId: null,
  nextCheckAt: null,
  plannedFor: null,
  provider: "serpapi",
  providerLabel: "SerpApi",
  selectionKind: "filter",
  snapshotAt: "2026-09-03T12:00:00.000Z",
  startedAt: "2026-09-03T12:00:00.000Z",
  status: "running",
  targetCount: 700,
  trigger: "manual",
};

function gscImport(
  state: "completed" | "failed" | "paused" | "queued" | "running" | "waiting_for_first_data",
): Extract<OperationSnapshot, { kind: "gsc_import" }> {
  const title =
    state === "completed"
      ? "Completed"
      : state === "failed"
        ? "Failed"
        : state === "paused"
          ? "Paused"
          : state === "queued"
            ? "Queued"
            : state === "waiting_for_first_data"
              ? "Waiting for data"
              : "Importing";
  const action: "pause" | "resume" | "retry" | null =
    state === "paused" ? "resume" : state === "queued" || state === "running" ? "pause" : null;
  return {
    capabilities: {
      pause: action === "pause",
      resume: action === "resume",
      retry: false,
    },
    id: "import_1",
    kind: "gsc_import",
    presentation: { action, supportingText: `${title}.`, title },
    progress: { done: 2, total: 16 },
    property: "sc-domain:example.com",
    state,
  };
}

function renderTray(
  operations: OperationSnapshot[],
  status: AppRealtimeValue["status"] = "live",
  defaultOpen = true,
) {
  return render(
    <AppRealtimeContext.Provider value={{ notifications: null, operations, status }}>
      <OperationsTray defaultOpen={defaultOpen} projectRef="prj_example" />
    </AppRealtimeContext.Provider>,
  );
}

describe("OperationsTray", () => {
  afterEach(() => vi.useRealTimers());

  it.each(["running", "queued"] as const)(
    "previews %s work on hover without moving focus",
    (state) => {
      vi.useFakeTimers();
      renderTray([gscImport(state)], "live", false);
      const trigger = screen.getByRole("button", { name: /open activity/ });
      fireEvent.pointerMove(trigger, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(500));

      const preview = screen.getByRole("tooltip");
      expect(preview).toHaveTextContent(gscImport(state).presentation.title);
      expect(preview).toHaveTextContent("2 / 16");
      expect(preview.querySelector("button, a")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body).toHaveFocus();

      vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 10, 100, 22));
      vi.spyOn(preview, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 38, 300, 200));
      fireEvent.pointerLeave(trigger, { pointerType: "mouse", clientX: 70, clientY: 32 });
      fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 70, clientY: 35 });
      expect(preview).toBeVisible();
      fireEvent.pointerMove(preview, { pointerType: "mouse" });
      expect(preview).toBeVisible();

      fireEvent.pointerLeave(preview, { pointerType: "mouse" });
      fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 300, clientY: 300 });
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    },
  );

  it("dismisses a hover preview on Escape and opens only the dialog on click after hover", async () => {
    renderTray([gscImport("running")], "live", false);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: /open activity/ });
    await user.hover(trigger);
    expect(await screen.findByRole("tooltip")).toBeVisible();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.unhover(trigger);
    await user.hover(trigger);
    expect(await screen.findByRole("tooltip")).toBeVisible();
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Activity" });
    expect(document.querySelector("[data-ui-tooltip]")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /pause/i })).toBeVisible();
    const close = within(dialog).getByRole("button", { name: "Close activity" });
    expect(close).toHaveFocus();
    await user.click(close);
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens on touch activation and skips hover on touch or while a pen is pressed", () => {
    vi.useFakeTimers();
    renderTray([gscImport("running")], "live", false);
    const trigger = screen.getByRole("button", { name: /open activity/ });
    fireEvent.pointerMove(trigger, { pointerType: "pen", buttons: 1 });
    fireEvent.touchStart(trigger);
    fireEvent.pointerMove(trigger, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(800));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.touchEnd(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Activity" })).toBeVisible();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens on Enter and restores focus on Escape without a hover preview", async () => {
    renderTray([gscImport("running")], "live", false);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: /open activity/ });
    await user.tab();
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Activity" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("keeps the idle Runs link free of hover previews", () => {
    vi.useFakeTimers();
    renderTray([], "live", false);
    fireEvent.pointerMove(screen.getByRole("link", { name: "Runs" }), { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each(["budget_exhausted", "usage_reconciliation_required"])(
    "does not promise recovery at reset for %s without confirmed amounts",
    (blockedReason) => {
      renderTray([{ ...rankCheck, status: "blocked", blockedReason, budget: null }]);
      expect(
        screen.getByText(
          "Usage needs review. Check budget and unresolved accounting before trying again.",
        ),
      ).toBeVisible();
      expect(screen.queryByText(/checks resume/)).not.toBeInTheDocument();
      expect(screen.queryByText(/\$0\.00/)).not.toBeInTheDocument();
    },
  );

  it("anchors the popover below the trigger with the notification-menu gap", () => {
    expect(operationsTrayPopoverOrigins).toEqual({
      anchorOrigin: { horizontal: "right", vertical: "bottom" },
      transformOrigin: { horizontal: "right", vertical: "top" },
    });
    expect(operationsTrayPaperStyle.marginTop).toBe("8px");
  });

  it("uses the shared spend-chip height and tokenized elevated paper", () => {
    expect(quietChipVariants({ size: "sm" })).toContain("h-[22px]");
    expect(operationsTrayPillClassName).toContain("h-[22px]");
    const { rerender } = renderTray([], "live", false);
    expect(screen.getByRole("link", { name: "Runs" })).toHaveClass("h-[22px]");

    rerender(
      <AppRealtimeContext.Provider
        value={{ notifications: null, operations: [rankCheck], status: "live" }}
      >
        <OperationsTray defaultOpen={false} projectRef="prj_example" />
      </AppRealtimeContext.Provider>,
    );
    expect(screen.getByRole("button", { name: "1 running operation, open activity" })).toHaveClass(
      "h-[22px]",
    );
    expect(operationsTrayPaperStyle).toMatchObject({
      backgroundColor: "var(--bg-elev)",
      border: "1px solid var(--border)",
      borderRadius: UI_RADIUS_ROLES.card,
      boxShadow: "none",
    });
  });

  it("keeps Runs available as a link when idle without opening the tray", () => {
    renderTray([], "live", false);

    const runs = screen.getByRole("link", { name: "Runs" });
    expect(runs).toHaveAttribute("href", projectRunsPath("prj_example"));
    runs.addEventListener("click", (event) => event.preventDefault());

    fireEvent.click(runs);

    expect(screen.queryByRole("dialog", { name: "Activity" })).not.toBeInTheDocument();
  });

  it("excludes a skipped occurrence from operations", () => {
    renderTray([
      {
        ...rankCheck,
        finishedAt: "2026-09-05T06:05:00.000Z",
        plannedFor: "2026-09-05T06:00:00.000Z",
        startedAt: null,
        status: "cancelled",
      },
    ]);

    expect(screen.getByRole("link", { name: "Runs" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Activity" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-operation-row]")).toBeNull();
  });

  it("leaves terminal imports out of the active tray", () => {
    renderTray([gscImport("completed")]);

    expect(screen.getByRole("link", { name: "Runs" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Activity" })).not.toBeInTheDocument();
  });

  it("implements the pill idle, active, and attention plan criterion", () => {
    const { rerender } = renderTray([], "live", false);
    expect(screen.getByRole("link", { name: "Runs" })).toBeInTheDocument();

    rerender(
      <AppRealtimeContext.Provider
        value={{ notifications: null, operations: [rankCheck], status: "live" }}
      >
        <OperationsTray defaultOpen projectRef="prj_example" />
      </AppRealtimeContext.Provider>,
    );
    expect(
      screen.getByRole("button", { hidden: true, name: "1 running operation, open activity" }),
    ).toHaveTextContent("1running");
    expect(
      screen
        .getByRole("button", { hidden: true, name: "1 running operation, open activity" })
        .querySelector(".bg-blue"),
    ).toBeInTheDocument();

    rerender(
      <AppRealtimeContext.Provider
        value={{
          notifications: null,
          operations: [{ ...gscImport("paused"), progress: { done: 1, total: 4 } }],
          status: "live",
        }}
      >
        <OperationsTray defaultOpen projectRef="prj_example" />
      </AppRealtimeContext.Provider>,
    );
    expect(
      screen.getByRole("button", { hidden: true, name: "1 waiting operation, open activity" }),
    ).toHaveTextContent("1waiting");
  });

  it("renders the provider-labelled running check from the snapshot", () => {
    renderTray([rankCheck]);

    expect(screen.getByRole("dialog", { name: "Activity" })).toBeInTheDocument();
    expect(screen.getByText("Manual run · 350 keywords by filter")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: /128 of 700 targets processed/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("128 / 700 targets")).toBeInTheDocument();
    expect(screen.getByText("SerpApi is returning results - ~4 min left.")).toBeInTheDocument();
    expect(screen.queryByText(/DataForSEO is returning results/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Manual run/ })).toHaveAttribute(
      "href",
      projectRunRankCheckPath("prj_example", rankCheck.id),
    );
  });

  it.each([
    ["completed", "partial", "Partial", "attention"],
    ["completed", "failed", "Failed", "critical"],
    ["completed", "deferred", "Deferred", "attention"],
    ["queued", null, "Queued", "info"],
    ["running", null, "Running", "info"],
    ["cancelling", null, "Cancelling", "neutral"],
  ] as const)("renders one %s/%s badge in the tray", (status, outcome, label, tone) => {
    renderTray([{ ...rankCheck, outcome, status }]);

    const row = document.querySelector("[data-operation-row]");
    expect(row).not.toBeNull();
    const badge = within(row as HTMLElement)
      .getByText(label)
      .closest("[data-status-chip-tone]");
    expect(badge).toHaveAttribute("data-status-chip-tone", tone);
  });

  it("keeps rank-check scope structural until the tray applies its feature catalog", () => {
    const single = operationPresentationFor(
      {
        ...rankCheck,
        keywordCount: 1,
        selectionKind: "single",
      },
      "prj_example",
    );
    const multiple = operationPresentationFor({ ...rankCheck, keywordCount: 2 }, "prj_example");

    expect(single.rankCheck).toMatchObject({ keywordCount: 1, selectionKind: "single" });
    expect(multiple.rankCheck).toMatchObject({ keywordCount: 2, selectionKind: "filter" });
    expect(single.meta).toBeNull();
    expect(multiple.meta).toBeNull();
  });

  it("shows when a running run is waiting for its next check", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-02T10:00:00.000Z"));
    renderTray([{ ...rankCheck, nextCheckAt: "2026-09-02T12:00:00.000Z" }]);

    expect(screen.getByText("Next check in 2 hours")).toBeInTheDocument();
  });

  it("closes the tray when its trigger is removed after operations drain", () => {
    const view = renderTray([rankCheck]);
    expect(screen.getByRole("dialog", { name: "Activity" })).toBeInTheDocument();

    view.rerender(
      <AppRealtimeContext.Provider value={{ notifications: null, operations: [], status: "live" }}>
        <OperationsTray defaultOpen projectRef="prj_example" />
      </AppRealtimeContext.Provider>,
    );

    expect(screen.queryByRole("dialog", { name: "Activity" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Runs" })).toBeInTheDocument();
  });

  it("omits the realtime transport chip so progress rows carry the live signal", () => {
    renderTray([rankCheck], "live");
    expect(screen.queryByRole("status", { name: "Live" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Polling" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Offline" })).not.toBeInTheDocument();
  });

  it("marks cached active operations as stale instead of claiming nothing is running", () => {
    renderTray([gscImport("running")], "offline");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Live updates are unavailable. Showing the last known operations.",
    );
    expect(screen.queryByText("Nothing running")).not.toBeInTheDocument();
  });

  it.each([
    ["queued", "queued", "pause"],
    ["running", "running", "pause"],
    ["waiting_for_first_data", "deferred", ""],
    ["paused", "deferred", "resume"],
    ["completed", "succeeded", ""],
    ["failed", "failed", ""],
  ] as const)("adapts gsc_import %s completely", (state, operationState, action) => {
    const presentation = operationPresentationFor(gscImport(state), "prj_example");

    expect(presentation).toMatchObject({
      action,
      state: operationState,
      gscImport: { presentationTitle: gscImport(state).presentation.title },
      title: "",
      unit: "",
      unitKind: "days",
    });
  });

  it("does not show a completed progress bar while an import is still running", () => {
    const operation = gscImport("running");
    const supportingText = "All planned days are imported. Import is still running.";
    renderTray([
      {
        ...operation,
        progress: { done: 488, total: 488 },
        presentation: { ...operation.presentation, supportingText },
      },
    ]);
    expect(screen.getByText("Search Console import · Importing")).toBeInTheDocument();
    expect(screen.getByText(supportingText)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("488 / 488 days")).not.toBeInTheDocument();
  });

  it("calls the authorized GSC pause action from the tray", async () => {
    actions.pause.mockResolvedValue({ ok: true, state: "paused" });
    renderTray([gscImport("running")]);

    fireEvent.click(screen.getByRole("button", { name: "Pause Search Console import" }));
    await vi.waitFor(() =>
      expect(actions.pause).toHaveBeenCalledWith({
        importId: "import_1",
        projectId: "prj_example",
        property: "sc-domain:example.com",
        transition: "pause",
      }),
    );
  });

  it("links GSC reconnect to the same stored property without dispatching an import action", () => {
    vi.clearAllMocks();
    renderTray([
      {
        capabilities: { pause: true, resume: false, retry: false },
        id: "import_1",
        kind: "gsc_import",
        presentation: {
          action: "reconnect",
          supportingText: "Reconnect Search Console to continue importing.",
          title: "Reconnect required",
        },
        progress: { done: 2, total: 16 },
        property: "sc-domain:example.com",
        state: "paused",
      },
    ]);

    const reconnect = screen.getByRole("link", { name: "Reconnect Search Console import" });
    const href = new URL(reconnect.getAttribute("href") ?? "", "https://app.example.com");
    expect(href.pathname).toBe("/api/integrations/google/install");
    expect(href.searchParams.get("projectId")).toBe("prj_example");
    expect(href.searchParams.get("property")).toBe("sc-domain:example.com");
    expect(href.searchParams.get("returnPath")).toBe(
      "/app/prj_example/search-console?property=sc-domain%3Aexample.com",
    );
    expect(actions.pause).not.toHaveBeenCalled();
    expect(actions.resume).not.toHaveBeenCalled();
    expect(actions.retry).not.toHaveBeenCalled();
  });

  it("does not offer GSC reconnect when the viewer cannot manage the import", () => {
    renderTray([
      {
        capabilities: { pause: false, resume: false, retry: false },
        id: "import_1",
        kind: "gsc_import",
        presentation: {
          action: "reconnect",
          supportingText: "Reconnect Search Console to continue importing.",
          title: "Reconnect required",
        },
        progress: { done: 2, total: 16 },
        property: "sc-domain:example.com",
        state: "paused",
      },
    ]);

    expect(
      screen.queryByRole("link", { name: "Reconnect Search Console import" }),
    ).not.toBeInTheDocument();
  });
});
