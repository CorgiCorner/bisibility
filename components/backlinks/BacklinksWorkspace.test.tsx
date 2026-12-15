import { SessionSpendProvider } from "@/components/cost-estimate/SessionSpendProvider";
import { renderWithBacklinksMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { AnalyzeBacklinksAction } from "@/lib/actions/backlinks";
import sharedMessages from "@/messages/core/en/shared.json";
import { act, fireEvent, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BacklinksWorkspace } from "./BacklinksWorkspace";
import { backlinksSnapshotFixture } from "./backlinks-fixtures";

const context = {
  cacheTtlSeconds: 86_400,
  costContext: { capCents: 5000, spentCents: 1200 },
  defaultTarget: "example.com",
  providerStatus: "connected" as const,
  recentTargets: [],
};
const loadMoreAction = vi.fn();

function renderWorkspace(overrides: Partial<ComponentProps<typeof BacklinksWorkspace>> = {}) {
  return render(
    <SessionSpendProvider>
      <BacklinksWorkspace
        analyzeAction={vi.fn() as unknown as AnalyzeBacklinksAction}
        context={context}
        loadMoreAction={loadMoreAction}
        projectId="prj_1"
        {...overrides}
      />
    </SessionSpendProvider>,
  );
}

function estimate(target: string) {
  return {
    cached: false,
    cachedUntil: null,
    costCents: 5,
    estimate: true as const,
    estimatedCostCents: 5,
    includeSubdomains: true,
    ok: true as const,
    provider: "dataforseo",
    target,
    targetScope: "site" as const,
  };
}

/** Mirrors the server: a dry run for estimateOnly, a snapshot for a paid call. */
function outcome(input: unknown) {
  const request = input as { estimateOnly?: boolean; target: string };
  return request.estimateOnly ? estimate(request.target) : snapshot(request.target);
}

function snapshot(target: string) {
  return {
    cached: false,
    cachedUntil: "2026-07-25T10:00:00.000Z",
    costCents: 5,
    fetchedAt: "2026-07-24T10:00:00.000Z",
    fetchedRowCount: 0,
    history: [],
    includeSubdomains: true,
    ok: true as const,
    provider: "dataforseo",
    rows: [],
    summary: {
      backlinksTotal: 0,
      brokenBacklinks: 0,
      brokenPages: 0,
      dofollowPct: 0,
      domainRank: 0,
      lostBacklinks: 0,
      lostReferringDomains: 0,
      newBacklinks: 0,
      newReferringDomains: 0,
      referringDomainsTotal: 0,
      referringPages: 0,
      spamScore: 0,
    },
    target,
    targetScope: "site" as const,
    totalRowsAvailable: 0,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("BacklinksWorkspace", () => {
  it.each([
    [2_592_000, "30 days"],
    [3_600, "1 hour"],
    [86_400, "1 day"],
  ])("shows the configured %i-second cache window before a lookup", (cacheTtlSeconds, duration) => {
    renderWorkspace({ context: { ...context, cacheTtlSeconds } });

    expect(
      screen.getByText(`Snapshots cached for ${duration} - reopening and re-slicing is free`),
    ).toBeInTheDocument();
  });

  it("reopens a recent legacy result read-only without changing its unknown source", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-24T12:00:00Z"));
    const analyzeAction = vi.fn(async (input: unknown) => {
      const request = input as { estimateOnly?: boolean };
      return request.estimateOnly
        ? {
            ...estimate("example.com"),
            provider: "unknown",
            cached: true,
            costCents: 0,
            estimatedCostCents: 0,
          }
        : {
            ...snapshot("example.com"),
            provider: "unknown",
            cached: true,
            costCents: 0,
            fetchedRowCount: 100,
            totalRowsAvailable: 200,
          };
    });
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      context: {
        ...context,
        recentTargets: [
          {
            cachedUntil: "2026-07-25T12:00:00Z",
            fetchedAt: "2026-07-24T10:00:00Z",
            includeSubdomains: true,
            provider: "unknown",
            resultLimit: 100,
            target: "example.com",
            targetScope: "site",
          },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /^example\.com/ }));
    await act(async () => vi.advanceTimersByTimeAsync(320));
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "unknown", maxCostCents: 0, estimateOnly: false }),
    );
    expect(screen.getByText("Source: Unknown source")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Refresh now|Load more/i }),
    ).not.toBeInTheDocument();
    expect(loadMoreAction).not.toHaveBeenCalled();
  });
  it.each(["no_provider", "needs_reauth"] as const)(
    "keeps cached backlinks readable without provider controls under %s",
    async (providerStatus) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-07-24T12:00:00Z"));
      const analyzeAction = vi.fn(async (input: unknown) =>
        (input as { estimateOnly?: boolean }).estimateOnly
          ? { ...estimate("example.com"), cached: true, costCents: 0, estimatedCostCents: 0 }
          : {
              ...backlinksSnapshotFixture,
              ...snapshot("example.com"),
              cached: true,
              costCents: 0,
              fetchedRowCount: 100,
              totalRowsAvailable: 200,
              rows: backlinksSnapshotFixture.rows,
            },
      );
      renderWorkspace({
        analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
        context: {
          ...context,
          providerStatus,
          supportingProviders: ["Fixture provider"],
          recentTargets: [
            {
              cachedUntil: "2026-07-25T12:00:00Z",
              fetchedAt: "2026-07-24T10:00:00Z",
              includeSubdomains: true,
              provider: "dataforseo",
              resultLimit: 100,
              target: "example.com",
              targetScope: "site",
            },
          ],
        },
      });
      fireEvent.click(screen.getByRole("button", { name: /^example\.com/ }));
      await act(async () => vi.advanceTimersByTimeAsync(320));
      expect(screen.getByRole("region", { name: "Backlinks results" })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: /Refresh now|Load 100 more/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", {
          name: /Connect a provider to get started|Reconnect to load new results/,
        }),
      ).not.toBeInTheDocument();
      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({ estimateOnly: false, maxCostCents: 0, fresh: false }),
      );
      expect(
        analyzeAction.mock.calls.every(([input]) => !(input as { fresh?: boolean }).fresh),
      ).toBe(true);
      expect(loadMoreAction).not.toHaveBeenCalled();
    },
  );

  it("re-estimates the explicitly selected provider without launching a paid analysis", async () => {
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      initialTarget: "example.com",
      context: {
        ...context,
        providers: [
          { label: "Fixture A", value: "fixture_a" },
          { label: "Fixture B", value: "fixture_b" },
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Backlink source" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fixture B" }));
    await act(async () => vi.advanceTimersByTimeAsync(320));
    expect(analyzeAction).toHaveBeenCalledTimes(1);
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({ estimateOnly: true, provider: "fixture_b", target: "example.com" }),
    );
    expect(loadMoreAction).not.toHaveBeenCalled();
  });
  it.each(["no_provider", "needs_reauth"] as const)(
    "shows one source explanation and action for %s",
    (providerStatus) => {
      renderWorkspace({
        context: { ...context, providerStatus, supportingProviders: ["Fixture provider"] },
      });
      const reconnect = providerStatus === "needs_reauth";
      expect(
        screen.getByText(
          reconnect
            ? "Reconnect the selected data source in Providers before running another search."
            : "Choose a supported data source in Providers to run a search.",
        ),
      ).toBeVisible();
      expect(screen.getAllByText("Supported providers: Fixture provider.")).toHaveLength(1);
      expect(screen.getAllByRole("link")).toHaveLength(1);
      const emptyPanel = screen.getByRole("region", {
        name: reconnect ? "Reconnect the selected data source" : "Choose a data source",
      });
      expect(within(emptyPanel).getAllByRole("link")).toHaveLength(1);
      expect(
        within(emptyPanel).getByRole("link", {
          name: reconnect ? "Reconnect provider" : "Choose a data source",
        }),
      ).toHaveAttribute("href", "/app/prj_1/providers");
      expect(
        screen.getAllByRole("link", {
          name: reconnect ? "Reconnect provider" : "Choose a data source",
        })[0],
      ).toHaveAttribute("href", "/app/prj_1/providers");
      expect(screen.getByRole("button", { name: /^Analyze/ })).toBeDisabled();
      expect(screen.queryByText("Connect DataForSEO to analyze backlinks")).not.toBeInTheDocument();
    },
  );

  it("prefills and prices a target supplied by a linking workspace", () => {
    render(
      <SessionSpendProvider>
        <BacklinksWorkspace
          analyzeAction={vi.fn() as unknown as AnalyzeBacklinksAction}
          context={context}
          initialEstimate={{ cached: false, costCents: 5, loading: false, valid: true }}
          initialTarget="linked.example"
          loadMoreAction={loadMoreAction}
          projectId="prj_1"
        />
      </SessionSpendProvider>,
    );

    expect(screen.getByText("linked.example")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Analyze/ })).toBeEnabled();
  });

  it("uses the server estimate path to validate a target and reveal its price", async () => {
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => {
      const target = (input as { target: string }).target;
      if (target === "not-valid") {
        return {
          ok: false as const,
          reason: "unsupported_target" as const,
          message: "Unsupported target.",
        };
      }
      return outcome(input);
    });
    renderWorkspace({ analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction });

    const input = screen.getByRole("textbox", { name: "Backlinks target" });
    fireEvent.change(input, { target: { value: "not-valid" } });
    await act(async () => vi.advanceTimersByTimeAsync(320));
    expect(screen.getByRole("button", { name: "Analyze" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "example.com" } });
    await act(async () => vi.advanceTimersByTimeAsync(320));
    expect(screen.getByRole("button", { name: /^Analyze/ })).toBeEnabled();
    expect(analyzeAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        estimateOnly: true,
        mode: "as_is",
        target: "example.com",
        targetScope: "site",
      }),
    );
  });

  it("refetches the price when the scope changes", async () => {
    // Exact-page scope is not billed the 12-month history, so a scope switch
    // moves the real price. Without a refetch the button kept the site-scope
    // number while the pricing popover showed the lower page-scope breakdown.
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
    renderWorkspace({ analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction });

    const input = screen.getByRole("textbox", { name: "Backlinks target" });
    fireEvent.change(input, { target: { value: "example.com" } });
    await act(async () => vi.advanceTimersByTimeAsync(320));
    analyzeAction.mockClear();

    fireEvent.click(screen.getByRole("radio", { name: "Exact page" }));
    await act(async () => vi.advanceTimersByTimeAsync(320));

    expect(analyzeAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        estimateOnly: true,
        includeSubdomains: false,
        target: "example.com",
        targetScope: "page",
      }),
    );
  });

  it("renders the idle-state copy without suggested target shortcuts", () => {
    renderWorkspace();

    const heading = screen.getByRole("heading", { level: 3, name: "Point it at any domain" });
    expect(heading.parentElement).toHaveClass("rounded-card", "border", "bg-bg-elev");
    expect(heading.parentElement?.querySelector('[data-module-mark="soft"]')).not.toBeNull();
    expect(screen.getByText("Price shown before each run.")).toBeInTheDocument();
    expect(screen.queryByText("Start with sites you already watch")).not.toBeInTheDocument();
    expect(screen.queryByText("this project")).not.toBeInTheDocument();
    expect(screen.queryByText("~$0.05 each, cached for a day once run")).not.toBeInTheDocument();
  });

  it("opens a cached recent target immediately", async () => {
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => {
      const request = input as {
        estimateOnly?: boolean;
        fresh?: boolean;
        target: string;
      };
      return {
        ...snapshot(request.target),
        cached: !request.fresh,
        costCents: request.fresh ? 5 : 0,
        estimate: request.estimateOnly,
        estimatedCostCents: 5,
      };
    });
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      context: {
        ...context,
        recentTargets: [
          {
            cachedUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
            fetchedAt: new Date(Date.now() - 41 * 60_000).toISOString(),
            includeSubdomains: true,
            resultLimit: 100,
            target: "example.org",
            targetScope: "site",
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Backlinks limit" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Top 500 links" }));
    fireEvent.click(screen.getByRole("button", { name: /example\.org.*whole site/i }));
    await act(async () => vi.advanceTimersByTimeAsync(320));

    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        estimateOnly: false,
        fresh: false,
        includeSubdomains: true,
        maxCostCents: 0,
        resultLimit: 100,
        target: "example.org",
        targetScope: "site",
      }),
    );
    expect(screen.getByRole("region", { name: "Backlinks results" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change target" }));
    expect(screen.getByRole("button", { name: /^Analyze/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Backlinks limit" })).toHaveTextContent(
      "Top 100 links",
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
    });
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        estimateOnly: false,
        fresh: true,
        acceptedPayment: { quoteToken: "fixture-consent" },
        resultLimit: 100,
        target: "example.org",
      }),
    );
  });

  it("replaces the idle state with the shared-style results skeleton while a cached target opens", async () => {
    let resolveReplay: ((value: ReturnType<typeof snapshot>) => void) | undefined;
    const analyzeAction = vi.fn(
      () =>
        new Promise<ReturnType<typeof snapshot>>((resolve) => {
          resolveReplay = resolve;
        }),
    );
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      context: {
        ...context,
        recentTargets: [
          {
            cachedUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
            fetchedAt: new Date(Date.now() - 41 * 60_000).toISOString(),
            includeSubdomains: true,
            resultLimit: 100,
            target: "example.org",
            targetScope: "site",
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /example\.org.*whole site/i }));

    expect(await screen.findByLabelText("Backlinks loading")).toBeInTheDocument();
    expect(screen.queryByText("Point it at any domain")).not.toBeInTheDocument();

    resolveReplay?.(snapshot("example.org"));
    expect(await screen.findByRole("region", { name: "Backlinks results" })).toBeInTheDocument();
  });

  it.each(["no_provider", "needs_reauth"] as const)(
    "never launches paid work for an expired recent target with %s",
    async (providerStatus) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-07-24T15:00:00.000Z"));
      const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
      renderWorkspace({
        analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
        context: {
          ...context,
          providerStatus,
          recentTargets: [
            {
              cachedUntil: "2026-07-24T14:59:59.000Z",
              fetchedAt: "2026-07-23T15:00:00.000Z",
              includeSubdomains: true,
              resultLimit: 100,
              target: "expired.example.org",
              targetScope: "site",
            },
          ],
        },
      });
      fireEvent.click(screen.getByRole("button", { name: /expired\.example\.org.*whole site/i }));
      await act(async () => vi.advanceTimersByTimeAsync(1000));
      expect(analyzeAction).toHaveBeenCalledTimes(1);
      expect(analyzeAction).toHaveBeenCalledWith(expect.objectContaining({ estimateOnly: true }));
      expect(screen.getByRole("button", { name: /^Analyze/ })).toBeDisabled();
      expect(screen.queryByRole("region", { name: "Backlinks results" })).not.toBeInTheDocument();
    },
  );

  it("only fills the form when a recent target snapshot has expired", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-24T15:00:00.000Z"));
    const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      context: {
        ...context,
        recentTargets: [
          {
            cachedUntil: "2026-07-24T14:59:59.000Z",
            fetchedAt: "2026-07-23T15:00:00.000Z",
            includeSubdomains: true,
            resultLimit: 100,
            target: "expired.example.org",
            targetScope: "site",
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /expired\.example\.org.*whole site/i }));
    await act(async () => vi.advanceTimersByTimeAsync(320));

    expect(analyzeAction).toHaveBeenCalledTimes(1);
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        estimateOnly: true,
        resultLimit: 100,
        target: "expired.example.org",
      }),
    );
    expect(
      screen.queryByText(
        "Backlinks could not be loaded. Check the target, provider connection, and budget.",
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Backlinks results" })).not.toBeInTheDocument();
  });

  it.each(["cost_limit_exceeded", "payment_quote_required"] as const)(
    "falls back to form fill when a cached replay loses its zero-cost race: %s",
    async (reason) => {
      vi.useFakeTimers();
      const analyzeAction = vi.fn(async (input: unknown) => {
        const request = input as { estimateOnly?: boolean; target: string };
        if (!request.estimateOnly) {
          return { ok: false as const, reason };
        }
        return estimate(request.target);
      });
      renderWorkspace({
        analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
        context: {
          ...context,
          recentTargets: [
            {
              cachedUntil: new Date(Date.now() + 3_600_000).toISOString(),
              fetchedAt: new Date(Date.now() - 3_600_000).toISOString(),
              includeSubdomains: true,
              resultLimit: 100,
              target: "racy.example.org",
              targetScope: "site",
            },
          ],
        },
      });

      fireEvent.click(screen.getByRole("button", { name: /racy\.example\.org.*whole site/i }));
      await act(async () => vi.advanceTimersByTimeAsync(320));

      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({
          estimateOnly: false,
          maxCostCents: 0,
          resultLimit: 100,
          target: "racy.example.org",
        }),
      );
      expect(
        screen.queryByText(
          "Backlinks could not be loaded. Check the target, provider connection, and budget.",
        ),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Backlinks results" })).not.toBeInTheDocument();
    },
  );

  it("requests the server estimate in page scope when Exact page is selected first", async () => {
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
    renderWorkspace({ analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction });

    fireEvent.click(screen.getByRole("radio", { name: "Exact page" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Backlinks target" }), {
      target: { value: "https://example.com/pricing" },
    });
    await act(async () => vi.advanceTimersByTimeAsync(320));

    expect(analyzeAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        estimateOnly: true,
        targetScope: "page",
      }),
    );
  });
});

it.each([
  ["budget_missing", sharedMessages.shared.errors.budgetMissing],
  [undefined, "Backlinks could not be loaded. Check the target, provider connection, and budget."],
] as const)(
  "budget regression: renders backlink failure copy for %s",
  async (budgetReason, message) => {
    const analyzeAction = vi.fn().mockResolvedValue({
      ok: false,
      reason: "budget_exhausted",
      ...(budgetReason ? { budgetReason } : {}),
    });
    renderWorkspace({
      analyzeAction: analyzeAction as AnalyzeBacklinksAction,
      initialTarget: "example.com",
      initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Analyze/ }));
    expect(await screen.findByText(message)).toBeVisible();
    expect(analyzeAction).toHaveBeenCalledWith(expect.objectContaining({ estimateOnly: false }));
  },
);

it("shows a wallet budget denial without a project settings link", async () => {
  const analyzeAction = vi
    .fn()
    .mockResolvedValue({ ok: false, reason: "wallet_budget_exhausted", costCents: 0 });
  renderWorkspace({
    analyzeAction,
    initialTarget: "example.com",
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
  });
  fireEvent.click(screen.getByRole("button", { name: /^Analyze/ }));
  expect(await screen.findByText("Deployment spending budget is exhausted.")).toBeVisible();
  expect(screen.queryByRole("link", { name: /raise.*budget/i })).not.toBeInTheDocument();
});

it("preserves unresolved protection when clicking the already-selected quick-pick domain", async () => {
  const analyzeAction = vi.fn().mockRejectedValueOnce(new Error("network drop"));
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    context: { ...context, competitorDomains: ["rival.example.com"] },
    initialTarget: "example.com",
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
  });

  const submit = screen.getByRole("button", { name: /^Analyze/ });
  fireEvent.click(submit);
  expect(await screen.findByText(/could not be loaded|failed/i)).toBeInTheDocument();
  expect(submit).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: /Your site/i }));
  expect(submit).toBeDisabled();
});

it("schedules a fresh estimate when correcting an unsupported protocol in site scope", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as { target: string };
    return req.target.startsWith("ftp://")
      ? { ok: false as const, reason: "unsupported_target" as const }
      : estimate(req.target);
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    initialEstimate: { cached: false, costCents: 0, loading: false, valid: false },
    initialTarget: "ftp://rival.com",
  });

  const submit = screen.getByRole("button", { name: /^Analyze/ });
  expect(submit).toBeDisabled();

  fireEvent.change(screen.getByRole("textbox", { name: "Backlinks target" }), {
    target: { value: "https://rival.com" },
  });
  await act(async () => vi.advanceTimersByTimeAsync(320));

  expect(analyzeAction).toHaveBeenLastCalledWith(
    expect.objectContaining({ estimateOnly: true, target: "https://rival.com" }),
  );
  expect(submit).toBeEnabled();
});

it("preserves pathname case in page scope when rapidly editing URL before debounce completes", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    initialScope: "page",
    initialTarget: "",
  });

  const input = screen.getByRole("textbox", { name: "Backlinks target" });
  fireEvent.change(input, { target: { value: "https://rival.com/News" } });
  await act(async () => vi.advanceTimersByTimeAsync(150));
  fireEvent.change(input, { target: { value: "https://rival.com/news" } });
  await act(async () => vi.advanceTimersByTimeAsync(320));

  expect(analyzeAction).toHaveBeenCalledTimes(1);
  expect(analyzeAction).toHaveBeenCalledWith(
    expect.objectContaining({
      estimateOnly: true,
      target: "https://rival.com/news",
      targetScope: "page",
    }),
  );
  vi.useRealTimers();
});

it("preserves unresolved protection on the retained snapshot and across scope changes", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as { estimateOnly?: boolean; target: string };
    if (req.estimateOnly) return estimate(req.target);
    throw new Error("network drop");
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    initialScope: "site",
    initialSnapshot: snapshot("example.com"),
    initialTarget: "example.com",
  });

  fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Change target" }));
  expect(screen.getByRole("button", { name: /^Analyze/ })).toBeDisabled();

  fireEvent.click(screen.getByRole("radio", { name: "Exact page" }));
  await act(async () => vi.advanceTimersByTimeAsync(320));
  expect(screen.getByRole("button", { name: /^Analyze/ })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("radio", { name: "Whole site" }));
  await act(async () => vi.advanceTimersByTimeAsync(320));
  const submit = screen.getByRole("button", { name: /^Analyze/ });
  expect(submit).toBeDisabled();
  fireEvent.click(submit);

  const nonEstimateCalls = analyzeAction.mock.calls.filter(
    (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
  );
  expect(nonEstimateCalls).toHaveLength(1);
  vi.useRealTimers();
});

it.each(["ftp://rival.com", "https://user@rival.com"])(
  "lets the site quick pick correct an unsupported target (%s)",
  async (invalidTarget) => {
    vi.useFakeTimers();
    const analyzeAction = vi.fn(async (input: unknown) => outcome(input));
    renderWorkspace({
      analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
      context: { ...context, competitorDomains: ["rival.com"] },
      initialEstimate: { cached: false, costCents: 0, loading: false, valid: false },
      initialScope: "site",
      initialTarget: invalidTarget,
    });

    const chip = screen.getByRole("button", { name: "rival.com" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip);
    await act(async () => vi.advanceTimersByTimeAsync(320));

    expect(screen.getByRole("button", { name: "Remove rival.com" })).toBeInTheDocument();
    expect(analyzeAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        estimateOnly: true,
        target: "rival.com",
        targetScope: "site",
      }),
    );
    expect(chip).toHaveAttribute("aria-pressed", "true");
    vi.useRealTimers();
  },
);

it("preserves unresolved protection across consecutive failures in different scopes", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as { estimateOnly?: boolean; target: string };
    if (req.estimateOnly) return estimate(req.target);
    throw new Error("network drop");
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    initialScope: "site",
    initialSnapshot: snapshot("example.com"),
    initialTarget: "example.com",
  });

  fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
  await act(async () => vi.advanceTimersByTimeAsync(0));

  fireEvent.click(screen.getByRole("button", { name: "Change target" }));
  fireEvent.click(screen.getByRole("radio", { name: "Exact page" }));
  await act(async () => vi.advanceTimersByTimeAsync(320));

  const submit = screen.getByRole("button", { name: /^Analyze/ });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await act(async () => vi.advanceTimersByTimeAsync(0));

  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Change target" }));
  expect(screen.getByRole("button", { name: /^Analyze/ })).toBeDisabled();

  fireEvent.click(screen.getByRole("radio", { name: "Whole site" }));
  await act(async () => vi.advanceTimersByTimeAsync(320));
  const wholeSiteSubmit = screen.getByRole("button", { name: /^Analyze/ });
  expect(wholeSiteSubmit).toBeDisabled();
  fireEvent.click(wholeSiteSubmit);

  const nonEstimateCalls = analyzeAction.mock.calls.filter(
    (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
  );
  expect(nonEstimateCalls).toHaveLength(2);
  vi.useRealTimers();
});

it("preserves an unresolved identity after opening a cached recent target on the same provider", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as { estimateOnly?: boolean; fresh?: boolean; target: string };
    if (req.estimateOnly) return estimate(req.target);
    if (req.target === "example.org") {
      return {
        ...snapshot("example.org"),
        cached: !req.fresh,
        costCents: 0,
        estimate: false,
        estimatedCostCents: 5,
      };
    }
    throw new Error("network drop");
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    context: {
      ...context,
      recentTargets: [
        {
          cachedUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
          fetchedAt: new Date(Date.now() - 41 * 60_000).toISOString(),
          includeSubdomains: true,
          resultLimit: 100,
          target: "example.org",
          targetScope: "site",
        },
      ],
    },
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    initialScope: "site",
    initialSnapshot: snapshot("example.com"),
    initialTarget: "example.com",
  });

  fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /example\.org.*whole site/i }));
  await act(async () => vi.advanceTimersByTimeAsync(320));
  expect(screen.getByRole("button", { name: /Refresh now/i })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Your site/i }));
  await act(async () => vi.advanceTimersByTimeAsync(320));
  expect(analyzeAction).toHaveBeenLastCalledWith(
    expect.objectContaining({ estimateOnly: true, target: "example.com", targetScope: "site" }),
  );
  const submit = screen.getByRole("button", { name: /^Analyze/ });
  expect(submit).toBeDisabled();
  fireEvent.click(submit);

  const nonEstimateExampleCalls = analyzeAction.mock.calls.filter((call) => {
    const req = call[0] as { estimateOnly?: boolean; target?: string } | undefined;
    return !req?.estimateOnly && req?.target === "example.com";
  });
  expect(nonEstimateExampleCalls).toHaveLength(1);
  vi.useRealTimers();
});

it("opens a cached recent target under a different provider on the first click after an unresolved refresh", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as {
      estimateOnly?: boolean;
      fresh?: boolean;
      provider?: string;
      target: string;
    };
    if (req.estimateOnly) return estimate(req.target);
    if (req.provider === "unknown") {
      return {
        ...snapshot("example.com"),
        cached: !req.fresh,
        costCents: 0,
        estimate: false,
        estimatedCostCents: 5,
        provider: "unknown",
      };
    }
    throw new Error("network drop");
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    context: {
      ...context,
      recentTargets: [
        {
          cachedUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
          fetchedAt: new Date(Date.now() - 41 * 60_000).toISOString(),
          includeSubdomains: true,
          provider: "unknown",
          resultLimit: 100,
          target: "example.com",
          targetScope: "site",
        },
      ],
    },
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    initialScope: "site",
    initialSnapshot: snapshot("example.com"),
    initialTarget: "example.com",
  });

  fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /example\.com.*whole site/i }));
  await act(async () => vi.advanceTimersByTimeAsync(320));

  expect(analyzeAction).toHaveBeenCalledWith(
    expect.objectContaining({
      estimateOnly: false,
      fresh: false,
      maxCostCents: 0,
      provider: "unknown",
      target: "example.com",
      targetScope: "site",
    }),
  );
  expect(screen.getByRole("region", { name: "Backlinks results" })).toBeInTheDocument();
  vi.useRealTimers();
});

it("blocks reopening a cached recent target on the same provider after an unresolved refresh", async () => {
  vi.useFakeTimers();
  const analyzeAction = vi.fn(async (input: unknown) => {
    const req = input as { estimateOnly?: boolean; target: string };
    if (req.estimateOnly) return estimate(req.target);
    throw new Error("network drop");
  });
  renderWorkspace({
    analyzeAction: analyzeAction as unknown as AnalyzeBacklinksAction,
    context: {
      ...context,
      recentTargets: [
        {
          cachedUntil: new Date(Date.now() + 24 * 3_600_000).toISOString(),
          fetchedAt: new Date(Date.now() - 41 * 60_000).toISOString(),
          includeSubdomains: true,
          provider: "dataforseo",
          resultLimit: 100,
          target: "example.com",
          targetScope: "site",
        },
      ],
    },
    initialEstimate: { cached: false, costCents: 5, loading: false, valid: true },
    initialScope: "site",
    initialSnapshot: snapshot("example.com"),
    initialTarget: "example.com",
  });

  fireEvent.click(screen.getByRole("button", { name: /Refresh now/ }));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByRole("button", { name: /Refresh now/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /example\.com.*whole site/i }));
  await act(async () => vi.advanceTimersByTimeAsync(320));

  const nonEstimateCalls = analyzeAction.mock.calls.filter(
    (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
  );
  expect(nonEstimateCalls).toHaveLength(1);
  vi.useRealTimers();
});

// Consent lifecycle is covered by the real useActionPaymentReview and workspace payment tests.
// These fixtures isolate existing report/cache/scope behavior after accepted consent.
vi.mock("@/components/action-payment/useActionPaymentReview", () => ({
  useActionPaymentReview: () => ({
    draft: null,
    close: vi.fn(),
    confirm: vi.fn(),
    selectOption: vi.fn(),
    request: (action: (input: unknown) => Promise<unknown>, input: Record<string, unknown>) =>
      action({
        ...input,
        estimateOnly: false,
        requirePayment: true,
        acceptedPayment: { quoteToken: "fixture-consent" },
      }),
  }),
}));
vi.mock("@/components/action-payment/ActionPaymentPrice", () => ({
  ActionPaymentPrice: () => <span>Review price</span>,
}));
