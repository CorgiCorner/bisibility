import { dataTableLayoutKey } from "@/components/ui/data-table/data-table-layout-store";
import { renderWithSearchInsightsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { FIRST_VIEW_ROWS } from "@/lib/search-insights/constants";
import { stubResizeObserver } from "@/tests/observers";
import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  SearchConsoleTabsLoading,
  SearchInsightsBodyLoading,
  SearchInsightsPageLoading,
} from "./SearchInsightsLoadingSkeletons";
import { ga4ConnectDismissalKey } from "./SearchInsightsSessionsCard";
import {
  searchInsightsBodySkeletonLayout,
  searchInsightsPagesSkeletonVariant,
} from "./search-insights-skeleton-layout";

beforeEach(stubResizeObserver);

describe("SearchInsightsBodyLoading", () => {
  it("omits the clicks chart by default and reserves settled DataTable box geometry", () => {
    const { container } = render(
      <SearchInsightsBodyLoading ariaLabel="Search Console data loading" />,
    );

    expect(container.querySelector("[data-search-insights-clicks-chart-skeleton]")).toBeNull();
    expect(container.querySelectorAll('[aria-hidden="true"] [role="status"]')).toHaveLength(0);
    const tables = container.querySelectorAll('[data-density="compact"]');
    expect(tables).toHaveLength(2);
    for (const table of tables) {
      const scroll = table.querySelector("[data-skeleton-scroll]") as HTMLElement | null;
      expect(scroll).not.toBeNull();
      expect((scroll?.firstElementChild as HTMLElement | null)?.style.minWidth).toBe("600px");
      const header = table.querySelector(".bg-table-header-bg") as HTMLElement | null;
      expect(header?.className).not.toContain("gap-4");
      expect(header?.className).not.toContain("px-4");
      const firstHeaderCell = header?.children[0] as HTMLElement | undefined;
      expect(firstHeaderCell?.style.flexBasis).toBe("200px");
      expect(firstHeaderCell?.style.flexGrow).toBe("1");
      expect(firstHeaderCell?.style.flexShrink).toBe("0");
      expect(table.querySelectorAll(".bg-table-header-bg .bg-border")).toHaveLength(6);
      expect(table.querySelectorAll("[data-skeleton-rows] > div")).toHaveLength(FIRST_VIEW_ROWS);
      expect(table.querySelector("[data-skeleton-pagination]")).not.toBeNull();
    }
    expect(container.querySelectorAll("button, [tabindex]")).toHaveLength(0);
  });

  it("includes the clicks chart skeleton when showClicksChart is enabled", () => {
    const { container } = render(
      <SearchInsightsBodyLoading ariaLabel="Search Console data loading" showClicksChart />,
    );

    expect(container.querySelector("[data-search-insights-clicks-chart-skeleton]")).not.toBeNull();
  });

  it("tells assistive technology the page is loading rather than empty", () => {
    const { container } = render(
      <SearchInsightsBodyLoading ariaLabel="Search Console data loading" />,
    );

    const region = container.querySelector("[aria-busy='true']");
    expect(region).toHaveAttribute("aria-label", "Search Console data loading");
  });

  it("keeps the page loading region neutral and contains the 4-tab navigation strip", () => {
    const { container } = render(
      <SearchInsightsPageLoading
        bodyAriaLabel="Search Console data loading"
        pageAriaLabel="Search Console page loading"
      />,
    );

    const region = screen.getByRole("region", { name: "Search Console page loading" });
    expect(region.closest("[aria-hidden='true']")).toBeNull();
    expect(container.querySelector("[data-search-insights-clicks-chart-skeleton]")).toBeNull();
    const strip = container.querySelector("[data-tab-strip]");
    expect(strip?.className).toContain("overflow-x-auto");
    const tabs = container.querySelector("[data-search-insights-loading-tabs]");
    expect(tabs?.className).toContain("gap-1");
    expect(tabs?.children).toHaveLength(4);
  });

  it("renders standalone tab navigation fallback inside an overflow-contained strip without controls", () => {
    const { container } = render(<SearchConsoleTabsLoading standalone />);
    const root = container.firstElementChild as HTMLElement | null;
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[data-tab-strip]")?.className).toContain("overflow-x-auto");
    const tabs = container.querySelector("[data-search-insights-loading-tabs]");
    expect(tabs?.className).toContain("gap-1");
    expect(tabs?.children).toHaveLength(4);
    expect(container.querySelectorAll("nav, a, button, [tabindex]")).toHaveLength(0);
  });

  it("reserves 704px and 708px pages geometry for Traffic and Traffic+key-events variants", () => {
    const traffic = render(
      <SearchInsightsBodyLoading
        ariaLabel="Search Console data loading"
        pagesVariant="traffic"
        showClicksChart
      />,
    );
    const trafficTables = traffic.container.querySelectorAll('[data-density="compact"]');
    expect(
      (trafficTables[0]?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement)
        ?.style.minWidth,
    ).toBe("600px");
    expect(
      (trafficTables[1]?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement)
        ?.style.minWidth,
    ).toBe("704px");
    traffic.unmount();

    const keyEvents = render(
      <SearchInsightsBodyLoading
        ariaLabel="Search Console data loading"
        pagesVariant="traffic-key-events"
        showClicksChart
      />,
    );
    const keTables = keyEvents.container.querySelectorAll('[data-density="compact"]');
    expect(
      (keTables[0]?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement)
        ?.style.minWidth,
    ).toBe("600px");
    expect(
      (keTables[1]?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement)
        ?.style.minWidth,
    ).toBe("708px");
    keyEvents.unmount();

    const testWindow = {
      current: { end: "2026-07-08", start: "2026-06-11" },
      previous: { end: "2026-06-10", start: "2026-05-14" },
    };
    const covered = {
      cursorDate: null,
      earliestTargetDate: "2026-05-14",
      finalizedThroughDate: "2026-07-08",
      state: "completed",
    };
    const ga4 = {
      importState: covered,
      keyEventsConfigured: true,
      property: "properties/1",
      status: "connected",
    };

    expect(
      searchInsightsPagesSkeletonVariant(null, { ...ga4, status: "not_connected" }, testWindow),
    ).toBe("search");
    expect(
      searchInsightsPagesSkeletonVariant(
        null,
        { ...ga4, importState: { ...covered, state: "running", cursorDate: "2026-06-01" } },
        testWindow,
      ),
    ).toBe("search");
    expect(
      searchInsightsPagesSkeletonVariant(
        null,
        { ...ga4, importState: { ...covered, earliestTargetDate: "2026-06-01" } },
        testWindow,
      ),
    ).toBe("search");
    expect(
      searchInsightsPagesSkeletonVariant(
        "traffic",
        {
          ...ga4,
          keyEventsConfigured: false,
          importState: { ...covered, earliestTargetDate: "2026-06-11" },
        },
        testWindow,
        "1",
      ),
    ).toBe("traffic");
    expect(
      searchInsightsPagesSkeletonVariant(
        "traffic",
        { ...ga4, keyEventsConfigured: false },
        testWindow,
      ),
    ).toBe("traffic");
    expect(searchInsightsPagesSkeletonVariant(null, ga4, testWindow)).toBe("traffic-key-events");
    expect(searchInsightsPagesSkeletonVariant("search", ga4, testWindow)).toBe("search");
    expect(
      searchInsightsBodySkeletonLayout({
        property: "sc-creator-profile:1",
        organicSessions: { ...ga4, status: "not_connected" },
        queryCount: 0,
        window: testWindow,
      }),
    ).toEqual({
      ga4Card: { kind: "none" },
      kpiCount: 4,
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      pagesVariant: "search",
      queryEmptyReason: "noTraffic",
      queryRows: 0,
      showConversionsCard: false,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });
    expect(
      searchInsightsBodySkeletonLayout({
        firstViewReady: false,
        property: "sc-domain:example.com",
        organicSessions: { ...ga4, status: "not_connected" },
        queryCount: 3,
        window: testWindow,
      }),
    ).toEqual({
      ga4Card: { kind: "connect" },
      kpiCount: 5,
      pagesEmptyReason: "waitingForDays",
      pagesRows: 10,
      pagesVariant: "search",
      queryEmptyReason: "waitingForDays",
      queryRows: 3,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });
    expect(
      searchInsightsBodySkeletonLayout({
        property: "sc-domain:example.com",
        organicSessions: ga4,
        window: testWindow,
      }),
    ).toEqual({
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      pagesVariant: "traffic-key-events",
      queryEmptyReason: "noTraffic",
      queryRows: 10,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: true,
    });
    expect(
      searchInsightsBodySkeletonLayout({
        currentClicks: 0,
        property: "sc-domain:example.com",
        organicSessions: ga4,
        window: testWindow,
      }),
    ).toEqual({
      ga4Card: { kind: "none" },
      kpiCount: 5,
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      pagesVariant: "traffic-key-events",
      queryEmptyReason: "noTraffic",
      queryRows: 10,
      showConversionsCard: true,
      showHiddenSessionsNote: true,
      showPagesLens: true,
    });
    expect(
      searchInsightsBodySkeletonLayout({
        currentClicks: 0,
        property: "sc-domain:example.com",
        organicSessions: { ...ga4, importState: null },
        window: testWindow,
      }),
    ).toEqual({
      ga4Card: { kind: "none" },
      kpiCount: 6,
      pagesEmptyReason: "noTraffic",
      pagesRows: 10,
      pagesVariant: "search",
      queryEmptyReason: "noTraffic",
      queryRows: 10,
      showConversionsCard: true,
      showHiddenSessionsNote: false,
      showPagesLens: false,
    });
  });

  it("matches connect, error, reauth, select, and manual GA4 skeleton structures and inert scrollers", () => {
    const dismissKey = ga4ConnectDismissalKey("prj_ga4_skel");
    localStorage.removeItem(dismissKey);
    const view = render(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        ga4Card={{ kind: "connect" }}
        kpiCount={5}
        projectId="prj_ga4_skel"
        showConversionsCard
        showHiddenSessionsNote
      />,
    );
    const card = view.container.querySelector('[data-search-insights-ga4-card-skeleton="connect"]');
    expect(card).not.toBeNull();
    expect(card?.children).toHaveLength(4);
    expect(card?.children[1]?.className).toContain("gap-0.5");
    expect(card?.children[2]?.className).toContain("ml-auto");
    expect(card?.children[3]?.className).toContain("p-1.25");
    expect(card?.textContent).toContain("Organic sessions (GA4)");
    expect(card?.textContent).toContain(
      "See which queries and landing pages bring engaged visitors",
    );
    const hiddenNote = view.container.querySelector(
      "[data-search-insights-hidden-sessions-skeleton]",
    );
    expect(hiddenNote).not.toBeNull();
    expect(hiddenNote?.querySelector(".h-\\[1lh\\]")).toBeNull();
    expect(
      view.container.querySelector("[data-skeleton-scroll]")?.closest("[inert]"),
    ).not.toBeNull();
    expect(view.container.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);

    localStorage.setItem(dismissKey, "dismissed");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: dismissKey, newValue: "dismissed" }));
    });
    expect(view.container.querySelector("[data-search-insights-ga4-card-skeleton]")).toBeNull();

    view.rerender(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        ga4Card={{ error: "Access denied by provider", kind: "oauth-error" }}
        kpiCount={5}
        projectId="prj_ga4_skel"
        showConversionsCard
      />,
    );
    const errCard = view.container.querySelector(
      '[data-search-insights-ga4-card-skeleton="oauth-error"]',
    );
    expect(errCard).not.toBeNull();
    expect(errCard?.querySelector(".border-border.bg-bg-elev")?.textContent).toContain(
      "Access denied by provider",
    );
    expect(errCard?.querySelectorAll(".h-\\[1lh\\]")).toHaveLength(0);

    view.rerender(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        ga4Card={{ failure: { action: "reconnect", reason: "auth" }, kind: "oauth-reauth" }}
        kpiCount={5}
        projectId="prj_ga4_skel"
        showConversionsCard
      />,
    );
    const reauthCard = view.container.querySelector(
      '[data-search-insights-ga4-card-skeleton="oauth-reauth"]',
    );
    expect(reauthCard).not.toBeNull();
    expect(reauthCard?.className).not.toContain("bg-bg-elev");
    expect(reauthCard?.querySelectorAll(".min-h-9")).toHaveLength(2);

    view.rerender(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        ga4Card={{ hasError: false, kind: "oauth-select" }}
        kpiCount={5}
        projectId="prj_ga4_skel"
        showConversionsCard
      />,
    );
    const selectCard = view.container.querySelector(
      '[data-search-insights-ga4-card-skeleton="oauth-select"]',
    );
    expect(selectCard).not.toBeNull();
    expect(selectCard?.querySelector(".h-10.w-10")).not.toBeNull();
    expect(selectCard?.querySelectorAll(".min-h-10.max-sm\\:min-h-11")).toHaveLength(3);
    expect(selectCard?.querySelector(".text-ui-body .text-ui-body")).toBeNull();
    expect(selectCard?.textContent).toContain("Use this property");

    view.rerender(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        ga4Card={{
          error: "Timeout",
          failureClass: "network",
          hasError: true,
          kind: "oauth-manual",
        }}
        kpiCount={5}
        projectId="prj_ga4_skel"
        showConversionsCard
      />,
    );
    const manualCard = view.container.querySelector(
      '[data-search-insights-ga4-card-skeleton="oauth-manual"]',
    );
    expect(manualCard).not.toBeNull();
    expect(manualCard?.querySelector(".bg-bg-sunken .bg-border")).not.toBeNull();
    expect(manualCard?.querySelector(".leading-\\[1\\.25\\]")).toBeNull();
    expect(manualCard?.querySelectorAll(".h-\\[13px\\].w-\\[13px\\]")).toHaveLength(2);
    expect(manualCard?.textContent).toContain("Use entered property");
    expect(manualCard?.textContent).toContain("Retry");
    expect(manualCard?.textContent).not.toContain("Use this property");
    expect(view.container.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);

    localStorage.removeItem(dismissKey);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: dismissKey, newValue: null }));
    });
    view.unmount();
  });

  it("reserves empty-card body for queryRows=0 and exact min(count, 10) rows for queries table", () => {
    const emptyView = render(
      <SearchInsightsBodyLoading
        ariaLabel="Loading"
        pagesVariant="search"
        queryEmptyReason="waitingForDays"
        queryRows={0}
        showPagesLens
      />,
    );
    const cards = emptyView.container.querySelectorAll("section.overflow-hidden.rounded-card");
    expect(cards[0]?.querySelector("[data-skeleton-empty]")?.textContent).toContain(
      "Waiting for the first finalized days",
    );
    expect(cards[0]?.querySelector("[data-density='compact']")).toBeNull();
    expect(cards[0]?.querySelector("[data-skeleton-pagination]")).toBeNull();
    expect(cards[1]?.querySelector("[data-search-insights-pages-lens-skeleton]")).not.toBeNull();
    expect(cards[1]?.querySelectorAll("[data-skeleton-rows] > div")).toHaveLength(FIRST_VIEW_ROWS);
    emptyView.unmount();

    const oneView = render(<SearchInsightsBodyLoading ariaLabel="Loading" queryRows={1} />);
    const oneTables = oneView.container.querySelectorAll('[data-density="compact"]');
    expect(oneTables[0]?.querySelectorAll("[data-skeleton-rows] > div")).toHaveLength(1);
    expect(oneTables[1]?.querySelectorAll("[data-skeleton-rows] > div")).toHaveLength(
      FIRST_VIEW_ROWS,
    );
    oneView.unmount();
  });

  it("matches 4, 5, and 6 KPI grid layouts, conversion card placeholder, and persisted query column widths", () => {
    const kpi4 = render(<SearchInsightsBodyLoading ariaLabel="Loading" kpiCount={4} />);
    const grid4 = kpi4.container.querySelector("[data-search-insights-kpi-grid]");
    expect(grid4?.className).toContain("lg:grid-cols-4");
    expect(grid4?.children).toHaveLength(4);
    expect(
      kpi4.container.querySelector("[data-search-insights-conversions-card-skeleton]"),
    ).toBeNull();
    kpi4.unmount();

    const kpi5 = render(
      <SearchInsightsBodyLoading ariaLabel="Loading" kpiCount={5} showConversionsCard />,
    );
    const grid5 = kpi5.container.querySelector("[data-search-insights-kpi-grid]");
    expect(grid5?.className).toContain("md:grid-cols-3");
    expect(grid5?.children).toHaveLength(5);
    expect(
      kpi5.container.querySelector("[data-search-insights-conversions-card-skeleton]"),
    ).not.toBeNull();
    kpi5.unmount();

    const storageKey = dataTableLayoutKey("search-insights-queries");
    const serialized = JSON.stringify({ columnSizing: { clicks: 120 }, columnVisibility: {} });
    const persisted = render(<SearchInsightsBodyLoading ariaLabel="Loading" kpiCount={6} />);
    localStorage.setItem(storageKey, serialized);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: storageKey, newValue: serialized }));
    });
    expect(
      persisted.container.querySelector("[data-search-insights-kpi-grid]")?.children,
    ).toHaveLength(6);
    const firstTable = persisted.container.querySelector('[data-density="compact"]');
    expect(
      (firstTable?.querySelector("[data-skeleton-scroll]")?.firstElementChild as HTMLElement)?.style
        .minWidth,
    ).toBe("640px");
    expect(
      (firstTable?.querySelectorAll(".bg-table-header-bg > div")[1] as HTMLElement | undefined)
        ?.style.flexBasis,
    ).toBe("120px");
    localStorage.removeItem(storageKey);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: storageKey, newValue: null }));
    });
    persisted.unmount();
  });
});
