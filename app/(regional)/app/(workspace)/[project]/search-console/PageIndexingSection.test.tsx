import { searchInsightsFeatureTestMessages } from "@/i18n/test-support/render-with-feature-messages";
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PageIndexingView } from "./PageIndexingSection";

const { loadPageIndexing } = vi.hoisted(() => ({ loadPageIndexing: vi.fn() }));

vi.mock("@/lib/search-index/ui-queries", () => ({ loadPageIndexing }));
vi.mock("@/lib/actions/page-indexing", () => ({}));
vi.mock("@/components/search-insights/page-indexing/PageIndexingTab", () => ({
  PageIndexingTab: () => <div data-testid="website-indexing" />,
}));
vi.mock("@/components/search-insights/page-indexing/SearchConsoleSitemapsTab", () => ({
  SearchConsoleSitemapsTab: () => <div data-testid="website-sitemaps" />,
}));

it.each(["page-indexing", "sitemaps"] as const)(
  "offers a return to AI Search when the %s tab requires a website",
  async (tab) => {
    loadPageIndexing.mockResolvedValue({
      canInspect: false,
      data: null,
      platformUnavailable: true,
    });
    await act(async () => {
      render(
        <PageIndexingView
          loadingLabel="Loading"
          messages={searchInsightsFeatureTestMessages}
          navigation={null}
          projectId="prj_1"
          query={{ period: "90", surface: "discover", tab }}
          runtime={{ locale: "en", timeZone: "UTC" }}
          tab={tab}
        />,
      );
    });

    expect(await screen.findByText("Unavailable for platform properties")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to AI Search" })).toHaveAttribute(
      "href",
      "/app/prj_1/search-console?period=90&surface=discover&tab=ai-search",
    );
    expect(screen.queryByTestId("website-indexing")).not.toBeInTheDocument();
    expect(screen.queryByTestId("website-sitemaps")).not.toBeInTheDocument();
  },
);
