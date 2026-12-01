import { FeatureMessagesProvider } from "@/components/i18n/FeatureMessagesProvider";
import { ProjectRankTrackerMessages } from "@/components/rank-tracker/ProjectRankTrackerMessages";
import buttonStyles from "@/components/ui/Button.module.css";
import { loadCoreMessages } from "@/i18n/catalog-loader.server";
import { activeLocaleValues } from "@/i18n/config";
import messages from "@/messages/core/en/project-rank-tracker.json";
import { act, fireEvent, render as renderDom, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { KeywordsFilterBar } from "./KeywordsFilterBar";

function render(children: ReactNode) {
  return renderDom(<ProjectRankTrackerMessages>{children}</ProjectRankTrackerMessages>);
}

const baseProps = {
  columnSizing: {},
  columns: [],
  columnVisibility: {},
  density: "standard" as const,
  filterChips: [],
  filterCount: 0,
  onClearFilters: vi.fn(),
  onColumnSizingChange: vi.fn(),
  onColumnVisibilityChange: vi.fn(),
  onDensityChange: vi.fn(),
  onOpenExport: vi.fn(),
  onOpenFilters: vi.fn(),
  onRefresh: vi.fn(),
  onRemoveFilter: vi.fn(),
  onSearchChange: vi.fn(),
  id: "filter-bar-table",
  searchValue: "",
};

describe("KeywordsFilterBar", () => {
  it("uses an injected non-English scoped message instead of an English fallback", () => {
    const nonEnglishMessages = {
      ...messages,
      projectRankTracker: {
        ...messages.projectRankTracker,
        list: {
          ...messages.projectRankTracker.list,
          filterBar: {
            ...messages.projectRankTracker.list.filterBar,
            activeFilters: "Filtros activos",
          },
        },
      },
    };

    renderDom(
      <FeatureMessagesProvider locale="en" messages={nonEnglishMessages} timeZone="UTC">
        <KeywordsFilterBar {...baseProps} filterCount={1} />
      </FeatureMessagesProvider>,
    );

    expect(screen.getByText("Filtros activos")).toBeInTheDocument();
  });

  it("renders the search via shared ToolbarSearch with a compact outlined surface", () => {
    render(<KeywordsFilterBar {...baseProps} />);

    const input = screen.getByRole("searchbox", { name: "Search keywords" });
    expect(input).toHaveAttribute("type", "search");
    expect(input).toHaveAttribute("id", "keywords-filter");
    expect(input).toHaveAttribute("placeholder", "Search keywords...");

    const label = input.closest("label");
    expect(label).toHaveClass(
      "h-8.5",
      "rounded-control",
      "border",
      "border-border-control",
      "bg-transparent",
    );
    expect(input).toHaveClass("text-[12.5px]");
  });

  it("calls onSearchChange with the new value when the search input changes", () => {
    const onSearchChange = vi.fn();
    render(<KeywordsFilterBar {...baseProps} onSearchChange={onSearchChange} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search keywords" }), {
      target: { value: "rank" },
    });
    expect(onSearchChange).toHaveBeenCalledWith("rank");
  });

  it("does not render the xl vertical divider", () => {
    const { container } = render(<KeywordsFilterBar {...baseProps} />);

    const dividers = container.querySelectorAll(".w-px.bg-border");
    expect(dividers).toHaveLength(0);
  });

  it("keeps one saved view with the search and table actions", () => {
    render(<KeywordsFilterBar {...baseProps} savedViewControl={<span>View: General</span>} />);
    expect(screen.getAllByText("View: General")).toHaveLength(1);
    expect(screen.queryByText("All locations")).toBeNull();
    expect(screen.getByRole("button", { name: "Display" })).toBeVisible();
  });

  it("signals a refresh from the More trigger", () => {
    render(<KeywordsFilterBar {...baseProps} refreshing />);
    const more = screen.getByRole("button", { name: "More table actions" });
    expect(more).toBeDisabled();
    expect(more).toHaveAttribute("aria-busy", "true");
  });

  it("wraps controls and keys search layout to the available table width", () => {
    const { container } = render(<KeywordsFilterBar {...baseProps} />);
    const label = screen.getByRole("searchbox", { name: "Search keywords" }).closest("label");
    expect(label).toHaveClass("keyword-toolbar-search", "flex-1");
    expect(label?.parentElement).toHaveClass("flex", "flex-wrap");
    expect(container.querySelector("[data-keywords-toolbar]")).toHaveClass("@container");
    expect(container.querySelector("[data-keywords-toolbar-actions]")).toHaveClass("flex-wrap");
  });

  it("renders filter chips and clear-all, and calls onClearFilters", () => {
    const onClearFilters = vi.fn();
    render(
      <KeywordsFilterBar
        {...baseProps}
        filterChips={[
          { key: "change", label: "Change: Improved" },
          { key: "lastCheck", label: "Last check: Failed" },
        ]}
        filterCount={2}
        onClearFilters={onClearFilters}
        searchValue="rank"
      />,
    );

    expect(screen.getByText("Change: Improved")).toBeInTheDocument();
    expect(screen.getByText("Last check: Failed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear all search and filters" }));
    expect(onClearFilters).toHaveBeenCalledOnce();
  });

  it("calls onRemoveFilter with the chip key when a filter chip is clicked", () => {
    const onRemoveFilter = vi.fn();
    render(
      <KeywordsFilterBar
        {...baseProps}
        filterChips={[{ key: "change", label: "Change: Improved" }]}
        filterCount={1}
        onRemoveFilter={onRemoveFilter}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Change: Improved" }));
    expect(onRemoveFilter).toHaveBeenCalledWith("change");
  });

  it("preserves the chips footprint when only the mobile scope chip is present", () => {
    render(
      <KeywordsFilterBar
        {...baseProps}
        scopeChip={<span data-testid="scope-chip">Scope: example.com</span>}
      />,
    );

    const chipsRow = screen.getByTestId("scope-chip").parentElement;
    expect(chipsRow).toHaveClass("min-h-7", "overflow-x-auto");
  });

  it("does not hide the chips row when filters are also active alongside the scope chip", () => {
    render(
      <KeywordsFilterBar
        {...baseProps}
        filterChips={[{ key: "change", label: "Change: Improved" }]}
        filterCount={1}
        scopeChip={<span data-testid="scope-chip">Scope: example.com</span>}
      />,
    );

    const chipsRow = screen.getByTestId("scope-chip").parentElement;
    expect(chipsRow).not.toHaveClass("lg:hidden");
  });
});

it("keeps filter clearing on the shared button and invokes the existing clear handler", () => {
  const onClearFilters = vi.fn();
  render(<KeywordsFilterBar {...baseProps} filterCount={1} onClearFilters={onClearFilters} />);
  const clear = screen.getByRole("button", { name: "Clear all search and filters" });
  expect(clear).toHaveClass(buttonStyles.root, buttonStyles.ghost);
  fireEvent.click(clear);
  expect(onClearFilters).toHaveBeenCalledOnce();
});

it("only renders the chip row while search, filters or a mobile scope need it", () => {
  const { container, rerender } = render(<KeywordsFilterBar {...baseProps} />);
  expect(container.querySelector("[data-keywords-filter-chips]")).toBeNull();
  rerender(
    <ProjectRankTrackerMessages>
      <KeywordsFilterBar
        {...baseProps}
        searchValue="long search"
        filterCount={1}
        filterChips={[{ key: "position", label: "Position: Top 3" }]}
      />
    </ProjectRankTrackerMessages>,
  );
  const row = container.querySelector("[data-keywords-filter-chips]");
  expect(row).toHaveClass("min-h-7", "overflow-x-auto");
  expect(row).not.toHaveClass("h-10", "flex-wrap");
  rerender(
    <ProjectRankTrackerMessages>
      <KeywordsFilterBar {...baseProps} />
    </ProjectRankTrackerMessages>,
  );
  expect(container.querySelector("[data-keywords-filter-chips]")).toBeNull();
});

describe("real rank tracker message loading", () => {
  for (const locale of activeLocaleValues) {
    it(`renders the toolbar using the app catalog slice for ${locale}`, async () => {
      const catalog = await loadCoreMessages(locale, [
        "shared",
        "projectMarkets",
        "projectRankTracker",
        "projectRuns",
      ]);
      const list = catalog.projectRankTracker.list;
      const { container } = renderDom(
        <FeatureMessagesProvider locale={locale} messages={catalog} timeZone="UTC">
          <KeywordsFilterBar
            {...baseProps}
            filterCount={1}
            filterChips={[{ key: "change", label: "Example" }]}
          />
        </FeatureMessagesProvider>,
      );
      expect(screen.getByRole("button", { name: list.toolbar.filters })).toBeInTheDocument();
      expect(screen.getByText(list.filterBar.activeFilters)).toBeInTheDocument();
      expect(screen.getByText(list.filterBar.clearAll)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: list.toolbar.moreActions }));
      expect(
        screen.getByRole("menuitem", { name: list.filterBar.refreshTable }),
      ).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/projectRankTracker\./);
      expect(list.toolbar.export).not.toMatch(/projectRankTracker\./);
      expect(catalog.projectRankTracker.keywordImport.management.saved.researchTrend).toBeTruthy();
    });
  }
});

it("updates edge fades when the filter row scrolls and content size changes", () => {
  const original = globalThis.ResizeObserver;
  let notifyResize: (() => void) | undefined;
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      notifyResize = () => callback([], this as unknown as ResizeObserver);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  } as typeof ResizeObserver;
  try {
    const { container } = render(<KeywordsFilterBar {...baseProps} filterCount={1} />);
    const row = container.querySelector<HTMLElement>("[data-keywords-filter-chips]");
    if (!row) throw new Error("Missing filter row");
    let scrollLeft = 0;
    let scrollWidth = 300;
    Object.defineProperties(row, {
      clientWidth: { configurable: true, get: () => 100 },
      scrollWidth: { configurable: true, get: () => scrollWidth },
      scrollLeft: { configurable: true, get: () => scrollLeft },
    });
    fireEvent.scroll(row);
    expect(container.querySelector('[data-filter-fade="start"]')).toBeNull();
    expect(container.querySelector('[data-filter-fade="end"]')).toBeInTheDocument();
    scrollLeft = 200;
    fireEvent.scroll(row);
    expect(container.querySelector('[data-filter-fade="start"]')).toBeInTheDocument();
    expect(container.querySelector('[data-filter-fade="end"]')).toBeNull();
    scrollLeft = 0;
    scrollWidth = 100;
    act(() => notifyResize?.());
    expect(container.querySelector("[data-filter-fade]")).toBeNull();
  } finally {
    globalThis.ResizeObserver = original;
  }
});
