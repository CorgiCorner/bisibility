import {
  projectRankTrackerFeatureTestMessages,
  renderWithFeatureMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { emptyKeywordFilters } from "@/lib/keywords/keyword-filter-model";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FiltersDrawer } from "./FiltersDrawer";

describe("FiltersDrawer localization boundary", () => {
  it("maps position, change, status, and SERP IDs to injected copy instead of facet labels", () => {
    const messages = structuredClone(projectRankTrackerFeatureTestMessages);
    const filters = messages.projectRankTracker.keywordImport.management.filters;
    filters.volumeMinimumAria = "Minimalna liczba wyszukiwań";
    filters.volumeMaximumAria = "Maksymalna liczba wyszukiwań";
    filters.filterPositionTop3 = "Pierwsza trójka";
    filters.filterChangeAny = "Dowolna zmiana";
    filters.filterLastCheckFailed = "Nieudane";
    filters.filterSerpFeatured = "Polecany fragment";
    filters.serpFeatures = "Elementy wyników";
    filters.aiOverviewShown = "Zapisany przegląd AI";
    filters.urls = "Adresy URL";
    const onChange = vi.fn();

    renderWithFeatureMessages(
      <FiltersDrawer
        basePath="/app/prj_abcdefghijklmnopqrstuvwx/rank-tracker"
        facets={{
          intents: [],
          positions: [
            { count: 3, id: "top3", label: "legacy English position label" },
            { count: 0, id: "top10", label: "legacy English position label" },
            { count: 0, id: "11-50", label: "legacy English position label" },
            { count: 0, id: "51-100", label: "legacy English position label" },
          ],
          tags: [],
          topics: [],
        }}
        filters={{ ...emptyKeywordFilters, lastCheck: "failed" }}
        onChange={onChange}
        onClose={vi.fn()}
        open
        rows={[]}
      />,
      { locale: "pl", messages },
    );

    expect(screen.getByRole("slider", { name: "Minimalna liczba wyszukiwań" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    expect(screen.getByRole("slider", { name: "Maksymalna liczba wyszukiwań" })).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    expect(screen.getByRole("button", { name: "Pierwsza trójka3" })).toHaveTextContent("3");
    expect(screen.getByRole("radio", { name: "Dowolna zmiana" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Nieudane" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: filters.measurementResult })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: filters.schedule })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Polecany fragment/ })).toBeInTheDocument();
    expect(screen.queryByText("legacy English position label")).not.toBeInTheDocument();
    const serp = screen.getByText("Elementy wyników").closest("section");
    const urls = screen.getByText("Adresy URL").closest("section");
    if (!serp || !urls) throw new Error("Expected SERP and URL filter sections");
    const savedAi = within(serp).getByRole("switch", { name: "Zapisany przegląd AI" });
    expect(savedAi).toHaveAccessibleDescription(filters.aiOverviewShownDescription);
    expect(within(urls).queryByRole("switch", { name: "Zapisany przegląd AI" })).toBeNull();
    fireEvent.click(savedAi);
    expect(onChange).toHaveBeenCalledWith({
      ...emptyKeywordFilters,
      lastCheck: "failed",
      aiOverviewShown: true,
    });
  });
});
