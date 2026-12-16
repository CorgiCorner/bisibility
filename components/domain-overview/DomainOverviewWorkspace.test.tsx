import { SessionSpendProvider } from "@/components/cost-estimate/SessionSpendProvider";
import { renderWithDomainOverviewMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { routerMock } from "@/tests/next-navigation";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DomainOverviewWorkspace } from "./DomainOverviewWorkspace";
import { domainOverviewReportFixture, domainOverviewScopeFixture } from "./fixtures";

const context = {
  catalogScopes: [],
  competitorDomains: ["competitor.example.com"],
  costContext: { capCents: 5000, spentCents: 100 },
  defaultTarget: "example.com",
  providerStatus: "connected" as const,
  recentTargets: [],
  trackedScopes: [],
};
const initialEstimate = {
  cached: false,
  costCents: 4,
  freshCostCents: 6,
  historyCostCents: 12,
  keywordPageCostCents: 2,
  loading: false,
  pagePageCostCents: 3,
  valid: true,
};

describe("DomainOverviewWorkspace", { timeout: 30_000 }, () => {
  it.each([
    { providerStatus: "no_provider", withScope: true },
    { providerStatus: "needs_reauth", withScope: true },
    { providerStatus: "no_provider", withScope: false },
    { providerStatus: "needs_reauth", withScope: false },
  ] as const)(
    "shows one source explanation and action for $providerStatus; scope available: $withScope",
    ({ providerStatus, withScope }) => {
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={vi.fn()}
            context={{ ...context, providerStatus, supportingProviders: ["Fixture provider"] }}
            initialEstimate={initialEstimate}
            initialOutcome={null}
            initialTarget="example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={withScope ? domainOverviewScopeFixture : undefined}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );
      const reconnect = providerStatus === "needs_reauth";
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
      expect(screen.getAllByText("Supported providers: Fixture provider.")).toHaveLength(1);
      expect(screen.getByRole("textbox", { name: "Domain or subdomain" })).toBeDisabled();
      expect(screen.queryByText("Connect DataForSEO to analyze domains")).not.toBeInTheDocument();
    },
  );

  it.each(["no_provider", "needs_reauth"] as const)(
    "keeps saved domain results local under %s",
    (providerStatus) => {
      const history = vi.fn();
      const keywords = vi.fn();
      const pages = vi.fn();
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={vi.fn()}
            context={{ ...context, providerStatus, supportingProviders: ["Fixture provider"] }}
            initialEstimate={initialEstimate}
            initialOutcome={domainOverviewReportFixture}
            initialTarget="example.com"
            loadHistoryAction={history}
            loadKeywordsPageAction={keywords}
            loadPagesPageAction={pages}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );
      expect(screen.getByText("Top organic keywords")).toBeVisible();
      expect(
        screen.queryByRole("button", { name: /Load history|Load next/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", {
          name: /Connect a provider to get started|Reconnect to load new results/,
        }),
      ).not.toBeInTheDocument();
      expect(history).not.toHaveBeenCalled();
      expect(keywords).not.toHaveBeenCalled();
      expect(pages).not.toHaveBeenCalled();
    },
  );

  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("runs an explicit priced analysis and publishes a shareable URL", async () => {
    const analyzeAction = vi.fn().mockResolvedValue(domainOverviewReportFixture);
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={initialEstimate}
          initialOutcome={null}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );
    const analyzeButton = screen.getByRole("button", { name: /analyze domain/i });
    expect(analyzeButton).toHaveAttribute("data-size", "input");
    expect(analyzeButton.style.height).toBe("");
    expect(analyzeButton.style.minHeight).toBe("");
    fireEvent.click(analyzeButton);
    await waitFor(() => expect(analyzeAction).toHaveBeenCalledTimes(1));
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        estimateOnly: false,
        acceptedPayment: { quoteToken: "fixture-consent" },
        target: "example.com",
      }),
    );
    await waitFor(() =>
      expect(window.location.pathname + window.location.search).toBe(
        "/app/prj_1/domain-overview?domain=example.com&researchScope=US%3Aen&scope=root",
      ),
    );
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("keeps the analysis form visible while the first report loads", async () => {
    const analyzeAction = vi.fn().mockReturnValue(new Promise(() => undefined));
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={initialEstimate}
          initialOutcome={null}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /analyze domain/i }));

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Domain or subdomain" })).toBeDisabled(),
    );
    expect(screen.getByRole("button", { name: /analyzing domain/i })).toBeDisabled();
    expect(screen.getByLabelText(/domain overview loading/i)).toBeInTheDocument();
  });

  it("caps a fresh refresh with the full estimate even when the report is cached", async () => {
    const analyzeAction = vi.fn().mockResolvedValue(domainOverviewReportFixture);
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={{ ...initialEstimate, cached: true, costCents: 0 }}
          initialOutcome={domainOverviewReportFixture}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /refresh now.*review price/i }));
    await waitFor(() => expect(analyzeAction).toHaveBeenCalledTimes(1));
    expect(analyzeAction).toHaveBeenCalledWith(
      expect.objectContaining({ fresh: true, acceptedPayment: { quoteToken: "fixture-consent" } }),
    );
  });

  it("keeps the cached report visible when a fresh refresh fails", async () => {
    const analyzeAction = vi.fn().mockResolvedValue({
      costCents: 0,
      ok: false,
      reason: "rate_limited",
      resetAt: Date.now() + 60_000,
    });
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={{ ...initialEstimate, cached: true, costCents: 0 }}
          initialOutcome={domainOverviewReportFixture}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /refresh now.*review price/i }));
    await waitFor(() => expect(analyzeAction).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /refresh now/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change target" }));
    expect(screen.getByRole("button", { name: /analyze domain/i })).toBeInTheDocument();
  });

  it("loads the next explicitly priced keyword page and appends it to the fetched rows", async () => {
    const firstPage = domainOverviewReportFixture.keywords;
    if (!firstPage.ok) throw new Error("Keyword fixture must be available");
    const loadKeywordsPageAction = vi.fn().mockResolvedValue({
      cached: false,
      costCents: 2,
      data: {
        costCents: 2,
        rows: [{ ...firstPage.data.rows[0], keyword: "loaded keyword" }],
        totalCount: 938,
      },
      fetchedAt: "2026-08-12T13:00:00.000Z",
      ok: true,
    });
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={vi.fn()}
          context={context}
          initialEstimate={{ ...initialEstimate, cached: true, costCents: 0 }}
          initialOutcome={domainOverviewReportFixture}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={loadKeywordsPageAction}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /load next 100 keywords/i }));
    await waitFor(() => expect(loadKeywordsPageAction).toHaveBeenCalledOnce());
    expect(loadKeywordsPageAction).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 100,
        acceptedPayment: { quoteToken: "fixture-consent" },
        offset: 100,
      }),
    );
    expect(await screen.findByText("loaded keyword")).toBeInTheDocument();
    expect(screen.getAllByTestId("domain-keyword-row")).toHaveLength(101);
  });

  it("keeps the current report visible while pricing a new draft", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn().mockResolvedValue(domainOverviewReportFixture);
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={context}
            initialEstimate={{ ...initialEstimate, cached: true, costCents: 0 }}
            initialOutcome={domainOverviewReportFixture}
            initialTarget="example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "Change target" }));
      const targetInput = screen.getByRole("textbox", { name: "Domain or subdomain" });
      fireEvent.change(targetInput, {
        target: { value: "other.example.com" },
      });
      expect(screen.getByRole("button", { name: /analyze domain/i })).toBeInTheDocument();
      expect(screen.getByText("Top organic keywords")).toBeInTheDocument();
      expect(screen.queryByText(/results below are still for/i)).not.toBeInTheDocument();
      expect(
        screen.getByText("example.com", { selector: "[data-domain-overview-target]" }),
      ).toBeInTheDocument();
      expect(routerMock.push).not.toHaveBeenCalled();
      const form = targetInput.closest("form");
      if (!form) throw new Error("Expected the analysis form");
      fireEvent.submit(form);
      expect(analyzeAction).not.toHaveBeenCalled();
      expect(screen.queryByLabelText("Recent domain analyses")).not.toBeInTheDocument();
      // Finish the scheduled estimate before jsdom teardown; it must remain estimate-only.
      await act(() => vi.advanceTimersByTimeAsync(320));
      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({ estimateOnly: true, target: "other.example.com" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps submit disabled when clicking the active quick pick after an unresolved lookup and clears the previous report when picking a rival", async () => {
    const analyzeAction = vi
      .fn()
      .mockRejectedValueOnce(new Error("network drop"))
      .mockResolvedValue({ ...domainOverviewReportFixture, target: "competitor.example.com" });
    const { rerender } = render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={initialEstimate}
          initialOutcome={null}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    const submit = screen.getByRole("button", { name: /analyze domain/i });
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());

    fireEvent.click(screen.getByRole("button", { name: /Your site/i }));
    expect(submit).toBeDisabled();

    rerender(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          key="with-report"
          analyzeAction={analyzeAction}
          context={context}
          initialEstimate={initialEstimate}
          initialOutcome={domainOverviewReportFixture}
          initialTarget="example.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    expect(screen.getByText("Top organic keywords")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "competitor.example.com" }));
    expect(screen.queryByText("Top organic keywords")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Domain or subdomain" })).toHaveValue(
      "competitor.example.com",
    );
  });

  it("preserves unresolved protection when switching from a root-overridden subdomain to its root chip", async () => {
    const analyzeAction = vi.fn().mockRejectedValueOnce(new Error("network drop"));
    render(
      <SessionSpendProvider>
        <DomainOverviewWorkspace
          analyzeAction={analyzeAction}
          context={{ ...context, competitorDomains: ["rival.com"] }}
          initialEstimate={initialEstimate}
          initialOutcome={null}
          initialScope="root"
          initialTarget="shop.rival.com"
          loadHistoryAction={vi.fn()}
          loadKeywordsPageAction={vi.fn()}
          loadPagesPageAction={vi.fn()}
          researchScope={domainOverviewScopeFixture}
          projectId="prj_1"
          projectRef="prj_1"
        />
      </SessionSpendProvider>,
    );

    const submit = screen.getByRole("button", { name: /analyze domain/i });
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());

    const chip = screen.getByRole("button", { name: "rival.com" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chip);
    expect(submit).toBeDisabled();
    expect(analyzeAction).toHaveBeenCalledTimes(1);
  });

  it("clears stale subdomain scope override when switching to a root competitor chip", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn().mockResolvedValue({
        ...initialEstimate,
        estimate: true,
        ok: true,
        target: "other-rival.com",
      });
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={{ ...context, competitorDomains: ["other-rival.com"] }}
            initialEstimate={initialEstimate}
            initialOutcome={domainOverviewReportFixture}
            initialScope="subdomain"
            initialTarget="shop.example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "other-rival.com" }));
      await act(() => vi.advanceTimersByTimeAsync(320));
      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({
          estimateOnly: true,
          scopeOverride: undefined,
          target: "other-rival.com",
        }),
      );
      expect(screen.getByRole("button", { name: /analyze domain/i })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves unresolved protection on draft-vs-loaded-report quick pick back to the failed domain", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn(async (raw: unknown) => {
        const input = raw as { estimateOnly?: boolean; target: string };
        if (input.estimateOnly) {
          return {
            ...domainOverviewReportFixture,
            ...initialEstimate,
            cached: false,
            estimate: true as const,
            estimatedCostCents: 4,
            freshEstimatedCostCents: 6,
            historyEstimatedCostCents: 12,
            keywordPageEstimatedCostCents: 2,
            ok: true as const,
            pagePageEstimatedCostCents: 3,
            target: input.target,
          };
        }
        throw new Error("network drop");
      });
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={{ ...context, competitorDomains: ["other.com"] }}
            initialEstimate={initialEstimate}
            initialOutcome={domainOverviewReportFixture}
            initialTarget="example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "Change target" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Domain or subdomain" }), {
        target: { value: "other.com" },
      });

      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.queryByRole("button", { name: /refresh/i })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Your site/i }));
      await act(async () => vi.advanceTimersByTimeAsync(320));
      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({ estimateOnly: true, target: "example.com" }),
      );
      expect(screen.queryByText("Top organic keywords")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Domain or subdomain" })).toHaveValue(
        "example.com",
      );
      const submit = screen.getByRole("button", { name: /analyze domain/i });
      expect(submit).toBeDisabled();
      fireEvent.click(submit);
      const nonEstimateCalls = analyzeAction.mock.calls.filter(
        (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
      );
      expect(nonEstimateCalls).toHaveLength(1);
      expect((nonEstimateCalls[0]?.[0] as { target?: string } | undefined)?.target).toBe(
        "example.com",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves unresolved protection on the retained report and across scope changes", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn(async (raw: unknown) => {
        const input = raw as { estimateOnly?: boolean; target: string };
        if (input.estimateOnly) {
          return {
            ...domainOverviewReportFixture,
            ...initialEstimate,
            cached: false,
            estimate: true as const,
            estimatedCostCents: 4,
            freshEstimatedCostCents: 6,
            historyEstimatedCostCents: 12,
            keywordPageEstimatedCostCents: 2,
            ok: true as const,
            pagePageEstimatedCostCents: 3,
            target: input.target,
          };
        }
        throw new Error("network drop");
      });
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={context}
            initialEstimate={initialEstimate}
            initialOutcome={{
              ...domainOverviewReportFixture,
              scope: "subdomain",
              target: "shop.example.com",
            }}
            initialScope="subdomain"
            initialTarget="shop.example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.queryByRole("button", { name: /refresh/i })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Change target" }));
      expect(screen.getByRole("button", { name: /analyze domain/i })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      await act(async () => vi.advanceTimersByTimeAsync(320));
      expect(screen.getByRole("button", { name: /analyze domain/i })).toBeEnabled();
      expect(screen.queryByRole("button", { name: /refresh/i })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      await act(async () => vi.advanceTimersByTimeAsync(320));
      const submit = screen.getByRole("button", { name: /analyze domain/i });
      expect(submit).toBeDisabled();
      fireEvent.click(submit);

      const nonEstimateCalls = analyzeAction.mock.calls.filter(
        (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
      );
      expect(nonEstimateCalls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not inherit a root scope override when picking a sibling subdomain chip", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn(async (raw: unknown) => {
        const input = raw as { estimateOnly?: boolean; target: string };
        return {
          ...domainOverviewReportFixture,
          ...initialEstimate,
          cached: false,
          estimate: true as const,
          estimatedCostCents: 4,
          freshEstimatedCostCents: 6,
          historyEstimatedCostCents: 12,
          keywordPageEstimatedCostCents: 2,
          ok: true as const,
          pagePageEstimatedCostCents: 3,
          target: input.target,
        };
      });
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={{ ...context, competitorDomains: ["news.example.com"] }}
            initialEstimate={initialEstimate}
            initialOutcome={null}
            initialScope="root"
            initialTarget="shop.example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      const chip = screen.getByRole("button", { name: "news.example.com" });
      expect(chip).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(chip);
      await act(async () => vi.advanceTimersByTimeAsync(320));

      expect(screen.getByRole("textbox", { name: "Domain or subdomain" })).toHaveValue(
        "news.example.com",
      );
      expect(analyzeAction).toHaveBeenCalledWith(
        expect.objectContaining({
          estimateOnly: true,
          scopeOverride: undefined,
          target: "news.example.com",
        }),
      );
      expect(chip).toHaveAttribute("aria-pressed", "true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves unresolved protection across consecutive failures in different scopes", async () => {
    vi.useFakeTimers();
    try {
      const analyzeAction = vi.fn(async (raw: unknown) => {
        const input = raw as { estimateOnly?: boolean; target: string };
        if (input.estimateOnly) {
          return {
            ...domainOverviewReportFixture,
            ...initialEstimate,
            cached: false,
            estimate: true as const,
            estimatedCostCents: 4,
            freshEstimatedCostCents: 6,
            historyEstimatedCostCents: 12,
            keywordPageEstimatedCostCents: 2,
            ok: true as const,
            pagePageEstimatedCostCents: 3,
            target: input.target,
          };
        }
        throw new Error("network drop");
      });
      render(
        <SessionSpendProvider>
          <DomainOverviewWorkspace
            analyzeAction={analyzeAction}
            context={context}
            initialEstimate={initialEstimate}
            initialOutcome={{
              ...domainOverviewReportFixture,
              scope: "subdomain",
              target: "shop.example.com",
            }}
            initialScope="subdomain"
            initialTarget="shop.example.com"
            loadHistoryAction={vi.fn()}
            loadKeywordsPageAction={vi.fn()}
            loadPagesPageAction={vi.fn()}
            researchScope={domainOverviewScopeFixture}
            projectId="prj_1"
            projectRef="prj_1"
          />
        </SessionSpendProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await act(async () => vi.advanceTimersByTimeAsync(0));

      fireEvent.click(screen.getByRole("button", { name: "Change target" }));
      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      await act(async () => vi.advanceTimersByTimeAsync(320));

      const submit = screen.getByRole("button", { name: /analyze domain/i });
      expect(submit).toBeEnabled();
      fireEvent.click(submit);
      await act(async () => vi.advanceTimersByTimeAsync(0));

      expect(screen.queryByRole("button", { name: /refresh/i })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Change target" }));
      expect(screen.getByRole("button", { name: /analyze domain/i })).toBeDisabled();

      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      await act(async () => vi.advanceTimersByTimeAsync(320));
      const subdomainSubmit = screen.getByRole("button", { name: /analyze domain/i });
      expect(subdomainSubmit).toBeDisabled();
      fireEvent.click(subdomainSubmit);

      const nonEstimateCalls = analyzeAction.mock.calls.filter(
        (call) => !(call[0] as { estimateOnly?: boolean } | undefined)?.estimateOnly,
      );
      expect(nonEstimateCalls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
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
