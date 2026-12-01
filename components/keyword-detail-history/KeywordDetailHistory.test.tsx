import { RetrievedResultsCard } from "@/components/keywords/RetrievedResultsCard";
import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { AttemptDiagnostics } from "@/lib/rank-reports/history-contract";
import { setNavigationState } from "@/tests/next-navigation";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attempt,
  fixtureHistoryPort,
  historyPages,
  observation,
  pagedHistory,
  snapshot,
} from "./history.test-fixture";
import type { HistoryRead, KeywordHistoryPort } from "./history-contract";
import { KeywordDetailHistory } from "./KeywordDetailHistory";
import { RecordedUrlHistory } from "./RecordedUrlHistory";
import { RetainedSnapshotCard } from "./RetainedSnapshotCard";

describe("keyword full retained history UI", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("opens Check log when the run URL arrives while the history is showing Rankings", () => {
    const port = fixtureHistoryPort();
    const readWindow = vi.spyOn(port, "readWindow");
    const history = <KeywordDetailHistory history={port} timeZone="UTC" />;
    const { rerender } = render(history);
    expect(screen.getByRole("radio", { name: "Rankings" })).toBeChecked();

    setNavigationState({ searchParams: { checkLogAt: "2026-10-07T08:48:58.055Z" } });
    rerender(<KeywordDetailHistory history={port} timeZone="UTC" />);
    expect(screen.getByRole("radio", { name: "Check log" })).toBeChecked();
    expect(screen.getByRole("table", { name: "Check log" })).toBeVisible();
    expect(readWindow).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "Rankings" }));
    expect(screen.getByRole("radio", { name: "Rankings" })).toBeChecked();
  });

  it("opens the anchored Check log on directed entry even when it was collapsed", () => {
    const key = "bisibility:keyword-sections:check-history:attempts";
    localStorage.setItem(key, "closed");
    const port = fixtureHistoryPort();
    const readPage = vi.spyOn(port, "readPage");
    const readWindow = vi.spyOn(port, "readWindow");
    const readSnapshot = vi.spyOn(port, "readSnapshot");
    render(<KeywordDetailHistory history={port} initialStream="attempts" timeZone="UTC" />);
    const log = document.getElementById("check-history") as HTMLElement;
    expect(log).toBeVisible();
    const logContent = within(log);
    expect(logContent.getByRole("radio", { name: "Check log" })).toBeChecked();
    expect(logContent.getByRole("table", { name: "Check log" })).toBeVisible();
    expect(screen.getByRole("button", { name: "History date window" })).toBeVisible();
    expect(localStorage.getItem(key)).toBe("closed");
    fireEvent.click(logContent.getByRole("button", { name: "Collapse Check history" }));
    expect(logContent.getByRole("button", { name: "Expand Check history" })).toBeVisible();
    fireEvent.click(logContent.getByRole("radio", { name: "Rankings" }));
    expect(logContent.getByRole("table", { name: "Ranking history" })).toBeVisible();
    fireEvent.click(logContent.getByRole("radio", { name: "Check log" }));
    expect(logContent.getByRole("button", { name: "Expand Check history" })).toBeVisible();
    expect(readPage).not.toHaveBeenCalled();
    expect(readWindow).not.toHaveBeenCalled();
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  it.each([
    ["provider_billing", "Provider billing issue", "Open providers", "/providers"],
    [
      "provider_transient",
      "Temporary provider error",
      "the provider’s activity",
      "https://app.dataforseo.com/api-errors",
    ],
    [
      "provider_usage_unconfirmed",
      "Usage unconfirmed",
      "the provider’s activity",
      "https://app.dataforseo.com/api-errors",
    ],
  ])(
    "explains %s and links to the relevant screen without retrying",
    async (errorCode, reason, action, path) => {
      const pages = historyPages(1);
      pages.attempts.records = [
        attempt(0, { status: "failed", provider: "dataforseo", errorCode }),
      ];
      const history = fixtureHistoryPort(pages);
      render(<KeywordDetailHistory history={history} initialStream="attempts" timeZone="UTC" />);

      fireEvent.click(screen.getByRole("button", { name: "Details" }));
      const details = within(await screen.findByRole("dialog", { name: "Details" }));
      expect(details.getByText(reason)).toBeVisible();
      expect(
        details.getByText("No confirmed ranking result was saved for this attempt."),
      ).toBeVisible();
      expect(details.getByText(errorCode)).toBeVisible();
      expect(details.getByRole("link", { name: action })).toHaveAttribute(
        "href",
        path.startsWith("/") ? `/app/${pages.attempts.projectId}${path}` : path,
      );
    },
  );

  it("keeps Details open across a new history snapshot while diagnostics are in flight", async () => {
    const pages = historyPages(1);
    const record = attempt(0, {
      status: "failed",
      provider: "dataforseo",
      errorCode: "provider_transient",
    });
    pages.attempts.records = [record];
    const port = fixtureHistoryPort(pages);
    type Result = HistoryRead<AttemptDiagnostics>;
    let resolveDiagnostics!: (result: Result) => void;
    const diagnostics = new Promise<Result>((resolve) => {
      resolveDiagnostics = resolve;
    });
    port.readAttemptDiagnostics = vi.fn(() => diagnostics);

    const view = (history: KeywordHistoryPort) => (
      <KeywordDetailHistory history={history} initialStream="attempts" timeZone="UTC" />
    );
    const { rerender } = render(view(port));
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByRole("dialog", { name: "Details" })).toBeVisible();

    const refreshed = historyPages(0);
    refreshed.observations.sourceDigest = "new-history-source";
    refreshed.attempts.sourceDigest = "new-history-source";
    rerender(view(fixtureHistoryPort(refreshed)));
    expect(screen.getByRole("dialog", { name: "Details" })).toBeVisible();

    await act(async () =>
      resolveDiagnostics({
        ok: true,
        value: {
          httpStatus: null,
          message: "Internal SE Server Error.",
          providerStatus: null,
          resultUnconfirmed: true,
          runId: "rcr_aaaaaaaaaaaaaaaaaaaaaaaa",
        },
      }),
    );
    const details = within(screen.getByRole("dialog", { name: "Details" }));
    expect(await details.findByText("Internal SE Server Error.")).toBeVisible();
    expect(port.readAttemptDiagnostics).toHaveBeenCalledExactlyOnceWith(record.id);
    fireEvent.click(details.getByRole("button", { name: "Close modal" }));
    expect(screen.queryByRole("dialog", { name: "Details" })).not.toBeInTheDocument();
  });

  it("remembers the Rankings and Check log disclosures independently", () => {
    localStorage.clear();
    const port = fixtureHistoryPort();
    const { unmount } = render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse Check history" }));
    fireEvent.click(screen.getByRole("radio", { name: "Check log" }));
    expect(screen.getByRole("table", { name: "Check log" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Rankings" }));
    expect(screen.getByRole("button", { name: "Expand Check history" })).toBeVisible();
    unmount();
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    expect(screen.getByRole("button", { name: "Expand Check history" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Check log" }));
    expect(screen.getByRole("table", { name: "Check log" })).toBeVisible();
    localStorage.clear();
  });
  it("does not fetch or perform provider work on mount or on switching already loaded streams", () => {
    const port = fixtureHistoryPort();
    port.readPage = vi.fn(port.readPage);
    port.readWindow = vi.fn(port.readWindow);
    port.readSnapshot = vi.fn(port.readSnapshot);
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    const table = screen.getByRole("table", { name: "Ranking history" });
    expect(table).not.toHaveTextContent("United States");
    fireEvent.click(within(table).getAllByRole("button", { name: "Details" })[0]);
    expect(screen.getByRole("dialog")).toHaveTextContent("United States");
    expect(screen.getByRole("dialog")).toHaveTextContent("Desktop");
    fireEvent.click(screen.getByRole("button", { name: "Close modal" }));
    expect(table.closest(".rounded-card")?.parentElement).toHaveClass("grid-cols-1", "min-w-0");
    expect(screen.getByRole("button", { name: "History date window" })).toHaveClass(
      "min-w-0",
      "max-w-full",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Check log" }));
    expect(screen.getByRole("table", { name: "Check log" })).toBeInTheDocument();
    expect(port.readPage).not.toHaveBeenCalled();
    expect(port.readWindow).not.toHaveBeenCalled();
    expect(port.readSnapshot).not.toHaveBeenCalled();
  });

  it("reads beyond240 attempts and observations without changing the whole-window count", async () => {
    const { first, rest } = pagedHistory();
    const port = fixtureHistoryPort(first);
    port.readPage = vi.fn(async ({ stream }: Parameters<typeof port.readPage>[0]) => ({
      ok: true as const,
      value: rest[stream],
    }));
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Load more history" }));
    await waitFor(
      () =>
        expect(
          screen
            .getByRole("table", { name: "Ranking history" })
            .querySelectorAll('[data-testid$="-body"] > [role="row"]'),
        ).toHaveLength(320),
      { timeout: 30_000 },
    );
    expect(screen.getAllByText("Showing 320 of 320 checks")).not.toHaveLength(0);
    fireEvent.click(screen.getByRole("radio", { name: "Check log" }));
    fireEvent.click(screen.getByRole("button", { name: "Load more history" }));
    await waitFor(
      () =>
        expect(
          screen
            .getByRole("table", { name: "Check log" })
            .querySelectorAll('[data-testid$="-body"] > [role="row"]'),
        ).toHaveLength(320),
      { timeout: 30_000 },
    );
    expect(port.readPage).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ stream: "observations", cursor: "observations-next" }),
    );
    expect(port.readPage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        stream: "attempts",
        cursor: "attempts-next",
        window: expect.objectContaining({ basis: "recorded_at" }),
      }),
    );
  }, 60_000);

  it("refuses a changed source on the next page and preserves the old snapshot without partial replacement", async () => {
    const { first, rest } = pagedHistory();
    const port = fixtureHistoryPort(first);
    port.readPage = async () => ({
      ok: true,
      value: { ...rest.observations, sourceDigest: "changed" },
    });
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Load more history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Saved data changed. Reload history to start a new snapshot.",
    );
    expect(
      screen
        .getByRole("table", { name: "Ranking history" })
        .querySelectorAll('[data-testid$="-body"] > [role="row"]'),
    ).toHaveLength(250);
    expect(screen.getByRole("button", { name: "Reload history" })).toBeInTheDocument();
  }, 30_000);

  it("opens only the clicked saved check and keeps its normalized position when raw detail expired", async () => {
    const port = fixtureHistoryPort();
    port.readSnapshot = vi.fn(port.readSnapshot);
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    const table = screen.getByRole("table", { name: "Ranking history" });
    const id = port.initial.observations.records[0]?.id;
    if (!id) throw new Error("Fixture requires an observation");
    fireEvent.click(within(table).getByRole("button", { name: `Open saved observation ${id}` }));
    const retained = await screen.findByTestId("retained-history-snapshot");
    expect(port.readSnapshot).toHaveBeenCalledWith({
      asOf: port.initial.observations.asOf,
      checkId: id,
    });
    expect(within(retained).getByText("#6")).toBeInTheDocument();
    expect(
      within(retained).getByText("Raw detail expired; normalized observations remain available."),
    ).toBeInTheDocument();
    expect(within(retained).getByText("Feature presence unavailable")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Run check|Extend snapshot/ }),
    ).not.toBeInTheDocument();
  });

  it("hides loaded history and snapshots after an explicit forbidden read outcome", async () => {
    const { first } = pagedHistory();
    const port = fixtureHistoryPort(first);
    port.readPage = async () => ({ ok: false, reason: "forbidden" });
    render(<KeywordDetailHistory history={port} timeZone="UTC" />);
    fireEvent.click(screen.getByRole("button", { name: "Load more history" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("History access is unavailable.");
    expect(screen.queryByRole("table", { name: "Ranking history" })).not.toBeInTheDocument();
  }, 30_000);

  it("renders the expected URL retained by each historical check", () => {
    const page = historyPages().observations;
    render(<RecordedUrlHistory page={page} timeZone="UTC" />);
    const table = screen.getByRole("table", { name: "Per-check recorded URLs" });
    expect(within(table).getAllByText("https://example.com/old-target")).toHaveLength(3);
  });

  it("refuses a selected snapshot from a foreign project rather than showing its normalized items", () => {
    const page = historyPages().observations;
    const record = page.records[0];
    if (!record) throw new Error("Fixture requires an observation");
    render(
      <RetrievedResultsCard
        history={{ page, snapshot: { ...snapshot(record), projectId: "prj_foreign" } }}
        timeZone="UTC"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Saved data changed.");
    expect(screen.queryByTestId("retained-history-snapshot")).not.toBeInTheDocument();
  });

  it("preserves legacy stored values with missing methodology as explicitly unqualified", () => {
    render(
      <RetainedSnapshotCard
        snapshot={snapshot(
          observation(0, {
            evidence: "unknown",
            position: null,
            reportedPosition: 2,
            configuredScope: null,
            effectiveScope: null,
            normalizationVersion: null,
            comparisonDigest: null,
            reason: "missing_scope",
          }),
        )}
        timeZone="UTC"
      />,
    );
    expect(screen.getByText("No confirmed position")).toBeInTheDocument();
    expect(screen.getByText("Saved position (unconfirmed): 2")).toBeInTheDocument();
    expect(screen.queryByText("#2")).not.toBeInTheDocument();
  });
});
