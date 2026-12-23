import { renderWithProjectRankTrackerMessages as render } from "@/i18n/test-support/render-with-feature-messages";
import { stubResizeObserver } from "@/tests/observers";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeywordGridViewport } from "./KeywordGridViewport";

function renderViewport() {
  render(
    <KeywordGridViewport
      columnSizing={{}}
      columns={[]}
      columnVisibility={{}}
      density="standard"
      id="viewport-table"
      onColumnSizingChange={vi.fn()}
      onColumnVisibilityChange={vi.fn()}
      onNavigate={vi.fn()}
      onPaginationChange={vi.fn()}
      onSelectionChange={vi.fn()}
      onSortingChange={vi.fn()}
      pagination={{ page: 1, pageSize: 25, pageSizeOptions: [25, 50, 100], rowCount: 0 }}
      paginationMode="client"
      rows={[]}
      selection={new Set()}
      sorting={{ direction: "asc", field: "position" }}
      sortingMode="client"
    />,
  );
}

describe("KeywordGridViewport", () => {
  it("remeasures the table position when available space changes", () => {
    const observers = stubResizeObserver();
    let top = 248;
    const bounds = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return new DOMRect(0, this.dataset.testid === "keywords-grid-viewport" ? top : 0, 900, 500);
      });
    try {
      renderViewport();
      const frame = screen.getByTestId("keywords-grid-viewport");
      const tableTop = () => frame.style.getPropertyValue("--rank-tracker-table-top");
      expect(tableTop()).toBe("248px");
      expect(frame).toHaveInlineStyle({ minHeight: "calc(298px + 2rem)" });
      top = 286;
      for (const observer of observers) observer.trigger([]);
      expect(tableTop()).toBe("286px");
      top = 212;
      fireEvent(window, new Event("resize"));
      expect(tableTop()).toBe("212px");
    } finally {
      bounds.mockRestore();
    }
  });

  it("lets the embedding own the outer frame while preserving table separators", () => {
    renderViewport();

    const viewport = screen.getByTestId("keywords-grid-viewport");
    const ancestorClasses = [];
    let ancestor = viewport.parentElement;
    while (ancestor) {
      ancestorClasses.push(...ancestor.classList);
      ancestor = ancestor.parentElement;
    }

    expect(ancestorClasses).not.toContain("overflow-x-auto");
    expect(viewport).toHaveClass("w-full", "min-w-0", "max-w-full", "overflow-hidden");
    expect(viewport).not.toHaveClass("min-w-[1080px]");

    const table = screen.getByRole("table", { name: "Rank tracker keywords" });
    expect(table).toHaveAttribute("data-bordered", "false");
    expect(table.parentElement).toBe(viewport);
    expect(table).toHaveClass("border-0");
    expect(table).toHaveClass("overflow-auto");
    const header = screen.getAllByRole("row")[0];
    expect(header).toHaveClass("border-y", "border-border");
    expect(header).not.toHaveClass("border-t-0");
    expect(screen.getByTestId("data-table-footer")).toHaveClass("border-t", "border-border");
  });
});
