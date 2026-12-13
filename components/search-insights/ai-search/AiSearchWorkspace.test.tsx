import { deferred } from "@/components/search-insights/search-insights-row-test-fixtures";
import { renderWithSearchInsightsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import type { AiSearchOverview } from "@/lib/search-insights/queries/ai-search";
import { routerMock } from "@/tests/next-navigation";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SearchInsightsDrawerContext } from "../drawers/useDrawerHandlers";
import { AiSearchDrawerTile } from "./AiSearchDrawerTile";
import { AiSearchWorkspace, type AiSearchWorkspaceProps } from "./AiSearchWorkspace";

const base = "/app/prj_1/search-console";
const property = { label: "example.com", value: "sc-domain:example.com" };

const overview = {
  coverage: { aggregateThrough: "2026-05-19", pagesThrough: "2026-05-19" },
  pages: [
    {
      clicks: 4,
      ctr: 0.02,
      impressions: 200,
      page: "https://example.com/guide",
      previousClicks: 0,
      signal: "low_ctr",
    },
    {
      clicks: 8,
      ctr: 0.4,
      impressions: 20,
      page: "https://example.com/faq",
      previousClicks: 0,
      signal: null,
    },
  ],
  pagesReady: true,
  perDay: [
    { clicks: 0, dateKey: "2026-05-18", impressions: 40 },
    { clicks: 12, dateKey: "2026-05-19", impressions: 180 },
  ],
  previousTotals: null,
  shareOfWebClicks: 0.2,
  shareOfWebImpressions: 0.1,
  status: "ready",
  totals: { clicks: 12, ctr: 12 / 220, impressions: 220 },
  window: { current: { end: "2026-05-19", start: "2026-05-18" }, previous: null },
} satisfies AiSearchOverview;

function renderWorkspace(overrides: Partial<AiSearchWorkspaceProps> = {}) {
  const loadAction = vi.fn<AiSearchWorkspaceProps["loadAction"]>();
  const openPage = vi.fn();
  render(
    <SearchInsightsDrawerContext.Provider
      value={{
        adding: new Set(),
        openList: vi.fn(),
        openPage,
        openQuery: vi.fn(),
        track: vi.fn(),
        tracked: new Set(),
      }}
    >
      <AiSearchWorkspace
        base={base}
        days={28}
        loadAction={loadAction}
        overview={overview}
        pageLimit={200}
        performanceHref={base}
        projectId="prj_1"
        property={property}
        query="property=sc-domain%3Aexample.com&surface=discover"
        surface="web"
        view="active"
        {...overrides}
      />
    </SearchInsightsDrawerContext.Provider>,
  );
  return { loadAction, openPage };
}

describe("AI Search workspace", () => {
  it("offers a route to connect when there is no property", () => {
    renderWorkspace({ overview: null, property: null });
    expect(screen.getByText("Connect Google Search Console")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Performance" })).toHaveAttribute("href", base);
    expect(screen.queryByRole("tab", { name: "Top pages" })).not.toBeInTheDocument();
  });

  it.each(["web", "webMultimodal", "discover"] as const)(
    "keeps period choice visible while waiting for %s",
    async (surface) => {
      renderWorkspace({
        surface,
        query: `property=sc-domain%3Aexample.com&surface=${surface}`,
        overview: { coverage: { aggregateThrough: null, pagesThrough: null }, status: "waiting" },
      });
      expect(screen.getByText("Waiting for the first AI Search sync")).toBeInTheDocument();
      expect(screen.queryByText("AI share of Web Search")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("radio", { name: "7 days" }));
      expect(routerMock.push).toHaveBeenCalledWith(
        `${base}?property=sc-domain%3Aexample.com&surface=${surface}&tab=ai-search&period=7`,
        { scroll: false },
      );
    },
  );

  it.each([
    ["Web", ""],
    ["Web (multimodal)", "webMultimodal"],
    ["Discover", "discover"],
  ] as const)("keeps property and period when switching to %s", async (label, surface) => {
    renderWorkspace({
      surface: "webMultimodal",
      query: "property=sc-domain%3Aexample.com&period=90&surface=webMultimodal",
    });
    const control = screen.getByRole("group", { name: "Search surface" });
    const option = within(control).getByRole("radio", { name: label });
    if (surface === "webMultimodal") {
      expect(option).toBeChecked();
      expect(option.nextElementSibling).toHaveClass("whitespace-nowrap");
      return;
    }
    await userEvent.click(option);
    const [href, options] = routerMock.push.mock.lastCall ?? [];
    const query = new URL(href, "https://example.com").searchParams;
    expect(query.get("tab")).toBe("ai-search");
    expect(query.get("property")).toBe(property.value);
    expect(query.get("period")).toBe("90");
    expect(query.get("surface")).toBe(surface || null);
    expect(options).toEqual({ scroll: false });
  });

  it.each([
    ["web", "Web"],
    ["webMultimodal", "Web (multimodal)"],
    ["discover", "Discover"],
  ] as const)("renders covered zero days as empty for %s", (surface, label) => {
    renderWorkspace({
      overview: {
        ...overview,
        pages: [],
        perDay: [{ dateKey: "2026-05-19", clicks: 0, impressions: 0 }],
        shareOfWebClicks: null,
        shareOfWebImpressions: null,
        totals: { clicks: 0, impressions: 0, ctr: null },
      },
      surface,
    });
    expect(screen.getByRole("radio", { name: label })).toBeChecked();
    expect(screen.getByText("No AI clicks or impressions in this window.")).toBeInTheDocument();
    expect(screen.queryByText("Waiting for the first AI Search sync")).not.toBeInTheDocument();
  });

  it.each(["webMultimodal", "discover"] as const)(
    "hides the share KPI and Web copy for %s",
    (surface) => {
      renderWorkspace({ surface });
      expect(screen.queryByText("AI share of Web Search")).not.toBeInTheDocument();
      expect(screen.queryByText("% of Web clicks")).not.toBeInTheDocument();
      expect(screen.queryByText(/AI Search is a subset of Web Search/)).not.toBeInTheDocument();
      expect(
        screen.getByText("AI share requires comparable overall data for this surface."),
      ).toBeInTheDocument();
    },
  );

  it("shows stored metrics, switches chart series, filters pages and opens their drawer", async () => {
    const { loadAction, openPage } = renderWorkspace();
    expect(screen.getByText("AI share of Web Search")).toBeInTheDocument();
    expect(screen.getByText("20.00%")).toBeInTheDocument();
    expect(screen.getByText("10.00% of Web Search impressions")).toBeInTheDocument();
    expect(screen.getByText(/AI Search is a subset of Web Search/)).toBeInTheDocument();
    expect(screen.getByText(/May 18, 2026\.$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Impressions" }));
    expect(screen.getByRole("radio", { name: "Impressions" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Low CTR (1)" }));
    const pages = screen.getByRole("tabpanel", { name: "Top pages" });
    expect(within(pages).queryByText("/faq")).not.toBeInTheDocument();
    const row = within(pages).getByText("/guide").closest<HTMLElement>('[role="row"]');
    expect(row).toHaveAttribute("tabindex", "0");
    row?.focus();
    await userEvent.keyboard("{Enter}");
    expect(openPage).toHaveBeenCalledWith({ path: "/guide", url: "https://example.com/guide" });
    expect(loadAction).not.toHaveBeenCalled();
  });

  it("plots impressions even on days without clicks", () => {
    renderWorkspace({ overview: { ...overview, perDay: [overview.perDay[0]] } });
    expect(screen.getByRole("region", { name: "Daily AI Search chart" })).toBeInTheDocument();
  });

  it("keeps stored data accessible and never loads live data for an archived property", async () => {
    const { loadAction } = renderWorkspace({
      hasActiveProperty: true,
      overview: {
        ...overview,
        window: { ...overview.window, current: { start: "2026-05-19", end: "2026-05-19" } },
      },
      query: "property=sc-domain%3Aexample.com&surface=discover&period=90",
      view: "archived",
    });
    expect(screen.getByRole("link", { name: "Back to active property" })).toHaveAttribute(
      "href",
      `${base}?surface=discover&period=90&tab=ai-search`,
    );
    expect(screen.queryByText(/Google reports generative AI metrics from/)).not.toBeInTheDocument();
    expect(screen.getByText(/Archived property/)).toBeInTheDocument();
    expect(screen.getByText("/guide")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Countries" }));
    expect(screen.getByText(/active, connected property only/)).toBeInTheDocument();
    expect(loadAction).not.toHaveBeenCalled();
  });

  it("filters and sorts all supplied rows before paginating", async () => {
    const pages = Array.from({ length: 25 }, (_, index) => ({
      ...overview.pages[0],
      clicks: 25 - index,
      impressions: index + 100,
      page: `https://example.com/guide-${index}`,
    }));
    renderWorkspace({ overview: { ...overview, pages } });
    expect(screen.queryByText("/guide-24")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sort Impressions ascending" }));
    await userEvent.click(screen.getByRole("button", { name: "Sort Impressions descending" }));
    expect(screen.getByText("/guide-24")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Filter pages" }), "guide-0");
    expect(screen.queryByText("/guide-24")).not.toBeInTheDocument();
    expect(screen.getByText("/guide-0")).toBeInTheDocument();
  });

  it("renders a readable country and keeps unknown codes", async () => {
    renderWorkspace({
      loadAction: vi.fn().mockResolvedValue({
        fetchedAt: "2026-06-01T10:00:00Z",
        rows: ["usa", "zzz"].map((key) => ({ clicks: 12, ctr: 0.02, impressions: 600, key })),
        status: "ready",
      }),
    });
    await userEvent.click(screen.getByRole("tab", { name: "Countries" }));
    expect(await screen.findByText("United States (USA)")).toBeInTheDocument();
    expect(screen.getByText("ZZZ")).toBeInTheDocument();
  });

  it("distinguishes unfinished page imports from a finalized window without rows", () => {
    renderWorkspace({ overview: { ...overview, pages: [], pagesReady: false } });
    expect(screen.getByText("Page rows are still syncing for this window.")).toBeInTheDocument();
    expect(screen.queryByText("No pages match this filter.")).not.toBeInTheDocument();
  });

  it("loads breakdowns on demand, ignores stale responses and retries a failed request", async () => {
    type Result = Awaited<ReturnType<AiSearchWorkspaceProps["loadAction"]>>;
    const country = deferred<Result>();
    const device = deferred<void>();
    const loadAction = vi
      .fn<AiSearchWorkspaceProps["loadAction"]>()
      .mockReturnValueOnce(country.promise)
      .mockImplementationOnce(async () => {
        await device.promise;
        throw new Error("Offline");
      })
      .mockResolvedValueOnce({ fetchedAt: "2026-06-01T10:00:00Z", rows: [], status: "ready" });
    renderWorkspace({ loadAction });
    expect(loadAction).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("tab", { name: "Countries" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading from Search Console");
    expect(loadAction).toHaveBeenLastCalledWith(expect.objectContaining({ dimension: "country" }));
    await userEvent.click(screen.getByRole("tab", { name: "Devices" }));
    await act(async () => country.resolve({ status: "needs_reauth" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading from Search Console");
    await act(async () => device.resolve());
    expect(await screen.findByText("This breakdown could not be loaded.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("Google reported no rows for this breakdown."),
    ).toBeInTheDocument();
    expect(loadAction).toHaveBeenCalledTimes(3);
    expect(loadAction).toHaveBeenLastCalledWith(expect.objectContaining({ dimension: "device" }));
  });

  it.each([
    ["needs_reauth", "Reconnect Search Console to load this breakdown."],
    ["rate_limited", "Search Console is busy. Try again in a few minutes."],
    ["activation_required", "Activate this project to load live breakdowns."],
  ] as const)("shows %s from the live action", async (status, message) => {
    renderWorkspace({ loadAction: vi.fn().mockResolvedValue({ status }) });
    await userEvent.click(screen.getByRole("tab", { name: "Countries" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

it("shows the Google AI Search drawer tile with stored values and its daily trend", () => {
  render(
    <AiSearchDrawerTile
      summary={{
        clicks: 2,
        ctr: 0.1,
        days: 1,
        impressions: 20,
        recentClicks: [null, 2],
        shareOfWebClicks: 0.25,
      }}
    />,
  );
  expect(screen.getByRole("heading", { name: "Google AI Search" })).toBeInTheDocument();
  expect(screen.getByText("25.00% of this page's web clicks")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "AI clicks per day (last 14 days)" })).toBeInTheDocument();
  expect(screen.getByText(/does not report queries or average position/)).toBeInTheDocument();
});
