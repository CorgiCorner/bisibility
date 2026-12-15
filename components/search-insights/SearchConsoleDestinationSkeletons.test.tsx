import { renderWithSearchInsightsMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { setNavigationState } from "@/tests/next-navigation";
import { describe, expect, it } from "vitest";
import { SearchConsoleTabs } from "./page-indexing/SearchConsoleTabs";
import {
  SearchConsoleAiSearchLoading,
  SearchConsoleIndexingLoading,
  SearchConsoleNoDataLoading,
} from "./SearchConsoleDestinationSkeletons";
import {
  SearchConsoleTabsLoading,
  SearchInsightsPageLoading,
} from "./SearchInsightsLoadingSkeletons";
import {
  aiSearchPagesColumnSpecs,
  INDEXING_GROUP_TILES_GRID_CLASS,
  INDEXING_REASONS_COLUMN_SPECS,
  INDEXING_SITEMAPS_COLUMN_SPECS,
} from "./search-insights-skeleton-layout";

describe("SearchConsoleDestinationSkeletons", () => {
  it("matches settled SearchConsoleTabs DOM order and forwards tab + surface via SearchInsightsPageLoading", () => {
    const settled = render(
      <SearchConsoleTabs
        active="performance"
        base="/app/p/search-console"
        notIndexed={null}
        query=""
      />,
    );
    const settledOrder = [...settled.container.querySelectorAll("a[href]")].map((link) => {
      const url = new URL(link.getAttribute("href") ?? "", "https://example.test");
      return url.searchParams.get("tab") ?? "performance";
    });
    settled.unmount();
    expect(settledOrder).toEqual(["performance", "ai-search", "page-indexing", "sitemaps"]);

    setNavigationState();
    for (const [tab, expectedView] of [
      ["performance", null],
      ["ai-search", "ai-search"],
      ["page-indexing", "page-indexing"],
      ["sitemaps", "sitemaps"],
    ] as const) {
      setNavigationState({ searchParams: { tab } });
      const { container, unmount } = render(
        <SearchInsightsPageLoading bodyAriaLabel="Loading body" pageAriaLabel="Loading page" />,
      );
      const renderedOrder = [
        ...container.querySelectorAll("[data-search-console-loading-tab]"),
      ].map((el) => el.getAttribute("data-search-console-loading-tab"));
      expect(renderedOrder).toEqual(settledOrder);
      expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(1);
      expect(container.querySelector(`[data-search-console-loading-tab="${tab}"]`)).toHaveAttribute(
        "data-active",
        "true",
      );
      if (expectedView) {
        expect(
          container.querySelector(`[data-search-console-loading-view="${expectedView}"]`),
        ).not.toBeNull();
      }
      expect(container.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
      unmount();
    }

    setNavigationState({ searchParams: { tab: "ai-search", surface: "discover" } });
    const discoverRoute = render(
      <SearchInsightsPageLoading bodyAriaLabel="Loading body" pageAriaLabel="Loading page" />,
    );
    expect(
      discoverRoute.container.querySelector("[data-ai-search-kpis-skeleton]")?.children,
    ).toHaveLength(3);
    const routeScroll = discoverRoute.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(routeScroll?.style.minWidth).toBe("804px");
    discoverRoute.unmount();
    setNavigationState();
  });

  it("matches settled geometry for page-indexing (including reasons table), sitemaps, ai-search, and no-data", () => {
    const indexing = render(
      <SearchConsoleIndexingLoading ariaLabel="Page indexing loading" tab="page-indexing" />,
    );
    const tilesGrid = indexing.container.querySelector("[data-indexing-group-tiles-skeleton]");
    expect(tilesGrid).toHaveClass(...INDEXING_GROUP_TILES_GRID_CLASS.split(" "));
    expect(tilesGrid?.firstElementChild?.className).toContain("p-3");
    const progressCard = indexing.container.querySelector("[data-indexing-progress-skeleton]");
    expect(progressCard?.className).toContain("p-3");
    expect(progressCard?.querySelector(".rounded-full")?.className).toContain("h-1.5");
    const reasonsCard = indexing.container.querySelector("[data-indexing-reasons-skeleton]");
    expect(reasonsCard?.querySelector("[data-density='compact']")).not.toBeNull();
    const reasonsHeader = reasonsCard?.querySelector(".bg-table-header-bg");
    expect(reasonsHeader?.children).toHaveLength(INDEXING_REASONS_COLUMN_SPECS.length);
    expect(reasonsHeader?.children[1]?.className).not.toContain("justify-end");
    const reasonsScroll = reasonsCard?.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(reasonsScroll?.style.minWidth).toBe("616px");
    indexing.unmount();

    const sitemaps = render(
      <SearchConsoleIndexingLoading ariaLabel="Sitemaps loading" tab="sitemaps" />,
    );
    expect(sitemaps.container.querySelector(".h-\\[30px\\].w-28")).not.toBeNull();
    const sitemapScroll = sitemaps.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(sitemapScroll?.style.minWidth).toBe("792px");
    expect(sitemaps.container.querySelector(".bg-table-header-bg")?.children).toHaveLength(
      INDEXING_SITEMAPS_COLUMN_SPECS.length,
    );
    sitemaps.unmount();

    const aiWeb = render(<SearchConsoleAiSearchLoading ariaLabel="AI web" surface="web" />);
    expect(aiWeb.container.querySelector("[data-ai-search-header-skeleton]")).not.toBeNull();
    expect(
      aiWeb.container.querySelector("[data-ai-search-chart-header-copy]")?.className,
    ).not.toContain("space-y-1");
    expect(aiWeb.container.querySelector("[data-ai-search-chart-skeleton]")?.className).toContain(
      "h-64",
    );
    expect(
      aiWeb.container.querySelector("[data-ai-search-breakdown-tabs-skeleton]")?.className,
    ).toContain("gap-0.5");
    expect(
      aiWeb.container.querySelector("[data-ai-search-breakdown-tabs-skeleton]")?.children,
    ).toHaveLength(3);
    expect(
      aiWeb.container.querySelector("[data-ai-search-signal-pills-skeleton] .h-8\\.5"),
    ).not.toBeNull();
    const kpiTiles = aiWeb.container.querySelector("[data-ai-search-kpis-skeleton]")?.children;
    expect(kpiTiles).toHaveLength(4);
    expect(kpiTiles?.[0]?.children).toHaveLength(4);
    expect(kpiTiles?.[1]?.children).toHaveLength(4);
    expect(kpiTiles?.[2]?.children).toHaveLength(4);
    expect(kpiTiles?.[3]?.children).toHaveLength(3);
    expect(kpiTiles?.[3]?.children[2]?.className).not.toContain("mt-1");
    expect(kpiTiles?.[3]?.children[2]?.className).not.toContain("gap-1");
    expect(kpiTiles?.[3]?.children[2]?.children).toHaveLength(2);
    expect(kpiTiles?.[3]?.children[2]?.children[1]?.className).toContain("mt-1");
    const webScroll = aiWeb.container.querySelector("[data-skeleton-scroll]")
      ?.firstElementChild as HTMLElement;
    expect(webScroll?.style.minWidth).toBe("984px");
    expect(aiWeb.container.querySelector(".bg-table-header-bg")?.children).toHaveLength(
      aiSearchPagesColumnSpecs(true).length,
    );
    aiWeb.unmount();

    const noData = render(<SearchConsoleNoDataLoading ariaLabel="No data" />);
    expect(noData.container.querySelector(".max-w-2xl")).toBeNull();
    noData.unmount();
  });

  it("renders inert standalone destination skeletons without controls", () => {
    for (const ui of [
      <SearchConsoleTabsLoading key="tabs" activeTab="ai-search" standalone />,
      <SearchConsoleIndexingLoading
        key="pi"
        ariaLabel="Page indexing loading"
        tab="page-indexing"
      />,
      <SearchConsoleIndexingLoading key="sm" ariaLabel="Sitemaps loading" tab="sitemaps" />,
      <SearchConsoleAiSearchLoading key="ai" ariaLabel="AI search loading" />,
      <SearchConsoleNoDataLoading key="nd" ariaLabel="No data loading" />,
    ]) {
      const { container, unmount } = render(ui);
      expect(container.querySelector("[aria-hidden='true'][inert]")).not.toBeNull();
      expect(container.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
      unmount();
    }
  });
});
