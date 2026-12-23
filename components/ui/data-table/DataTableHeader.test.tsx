import {
  renderWithFeatureMessages,
  sharedControlTestMessages,
} from "@/i18n/test-support/render-with-feature-messages";
import { fireEvent, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DataTable } from "./DataTable";
import type { DataTableColumn } from "./data-table-types";

function render(ui: React.ReactElement) {
  return renderWithFeatureMessages(ui, { messages: sharedControlTestMessages });
}

type Row = { id: string; name: string; score: number };

const columns: readonly DataTableColumn<Row>[] = [
  { accessorKey: "name", header: "Name", meta: { pin: "left", title: "Name" }, size: 160 },
  {
    accessorKey: "score",
    header: "Score",
    meta: { align: "end", sortField: "ranking", title: "Score" },
    size: 100,
    sortDescFirst: true,
  },
];

function Table({
  bordered,
  onSortingChange = vi.fn(),
}: {
  bordered?: boolean;
  onSortingChange?: (value: unknown) => void;
}) {
  return (
    <DataTable
      ariaLabel="Sortable rows"
      bordered={bordered}
      columns={columns}
      id="header-unit-table"
      onSortingChange={onSortingChange}
      rows={[
        { id: "a", name: "Alpha", score: 2 },
        { id: "b", name: "Beta", score: 1 },
      ]}
      sorting={null}
    />
  );
}

describe("DataTableHeader", () => {
  it("names columns without including their resize control values", () => {
    render(<Table />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Score" })).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Resize Score column" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  });

  it("keeps visible translated labels when headers have help text or custom content", () => {
    render(
      <DataTable
        ariaLabel="Helpful columns"
        columns={[
          {
            accessorKey: "name",
            header: "Sessions",
            meta: {
              headerHelp: "Analytics sources for this column",
              title: "Long help about sessions",
            },
          },
          { accessorKey: "score", id: "raw-score", header: () => <span>Translated score</span> },
        ]}
        id="helpful-headers"
        onSortingChange={vi.fn()}
        rows={[{ id: "a", name: "Alpha", score: 2 }]}
        sorting={null}
      />,
    );
    const sessions = screen.getByRole("columnheader", { name: "Sessions" });
    expect(
      within(sessions).getByRole("button", { name: "Analytics sources for this column" }),
    ).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Translated score" })).toBeInTheDocument();
  });

  it("layers an opaque table surface below the transparent sticky header", () => {
    render(<Table />);
    const headerGroup = screen.getAllByRole("rowgroup")[0];
    const headerRow = screen.getAllByRole("row")[0];
    const pinnedHeader = headerGroup?.querySelector('[data-column-id="name"]');

    expect(headerGroup).toHaveClass("sticky", "bg-bg-elev");
    expect(headerRow).toHaveClass("bg-table-header-bg", "font-semibold");
    expect(pinnedHeader).toHaveInlineStyle({ backgroundColor: "var(--bg-elev)" });
    expect(pinnedHeader).toHaveClass(
      "group-data-[scrolled=true]/table:shadow-[inset_-1px_0_0_var(--border)]",
    );
  });

  it("draws the header top rule itself only when the table is borderless", () => {
    const { rerender } = render(<Table />);
    const table = screen.getByRole("table");
    const headerRow = screen.getAllByRole("row")[0];

    expect(table).toHaveAttribute("data-bordered", "true");
    expect(table).not.toHaveClass("-mt-px");
    expect(headerRow).toHaveClass("border-t-0", "border-b");

    rerender(<Table bordered={false} />);
    expect(table).toHaveAttribute("data-bordered", "false");
    expect(table).toHaveClass("border-0");
    expect(table).not.toHaveClass("-mt-px");
    expect(headerRow).toHaveClass("border-y");
    expect(headerRow).not.toHaveClass("border-t-0");
  });

  it("moves visible unpinned columns by keyboard and keeps sorting separate", () => {
    const onSortingChange = vi.fn();
    const onOrderChange = vi.fn();
    function ReorderableTable() {
      const [order, setOrder] = useState<readonly string[]>(["name", "score", "hidden", "volume"]);
      return (
        <DataTable
          ariaLabel="Reorderable columns"
          columnOrder={order}
          columns={[
            ...columns,
            { accessorKey: "name", id: "hidden", header: "Hidden" },
            { accessorKey: "score", id: "volume", header: "Volume" },
          ]}
          columnVisibility={{ hidden: false }}
          id="reorderable-headers"
          onColumnOrderChange={(next) => {
            onOrderChange(next);
            setOrder(next);
          }}
          onSelectionChange={vi.fn()}
          onSortingChange={onSortingChange}
          rows={[{ id: "a", name: "Alpha", score: 2 }]}
          selection={new Set()}
          sorting={null}
        />
      );
    }
    render(<ReorderableTable />);
    expect(screen.queryByRole("button", { name: "Reorder Name column" })).toBeNull();
    const grip = screen.getByRole("button", { name: "Reorder Score column" });
    grip.focus();

    fireEvent.keyDown(grip, { key: "ArrowRight", altKey: true });

    expect(onOrderChange).toHaveBeenCalledExactlyOnceWith(["name", "volume", "hidden", "score"]);
    expect(screen.getAllByRole("columnheader").map((header) => header.dataset.columnId)).toEqual([
      "selection",
      "name",
      "volume",
      "score",
    ]);
    expect(grip).toHaveFocus();
    expect(onSortingChange).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("columnheader", { name: "Score" })).getByRole("button", {
        name: "Sort Score descending",
      }),
    );
    expect(onSortingChange).toHaveBeenCalledWith({ direction: "desc", field: "ranking" });
  });

  it("cycles descending-first sort through descending, ascending and default", () => {
    const onSortingChange = vi.fn();
    const { rerender } = render(<Table onSortingChange={onSortingChange} />);
    const score = screen.getByRole("button", { name: "Sort Score descending" });

    fireEvent.click(score);
    expect(onSortingChange).toHaveBeenLastCalledWith({ direction: "desc", field: "ranking" });
    rerender(
      <DataTable
        ariaLabel="Sortable rows"
        columns={columns}
        id="header-unit-table"
        onSortingChange={onSortingChange}
        rows={[{ id: "a", name: "Alpha", score: 2 }]}
        sorting={{ direction: "desc", field: "ranking" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sort Score ascending" }));
    expect(onSortingChange).toHaveBeenLastCalledWith({ direction: "asc", field: "ranking" });
    rerender(
      <DataTable
        ariaLabel="Sortable rows"
        columns={columns}
        id="header-unit-table"
        onSortingChange={onSortingChange}
        rows={[{ id: "a", name: "Alpha", score: 2 }]}
        sorting={{ direction: "asc", field: "ranking" }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear Score sorting" }));
    expect(onSortingChange).toHaveBeenLastCalledWith(null);
  });

  it("resizes from the keyboard, restores on Escape and resets on double click", () => {
    render(<Table />);
    const root = screen.getByTestId("header-unit-table");
    const handle = screen.getByRole("separator", { name: "Resize Score column" });

    expect(root.style.getPropertyValue("--dt-col-score")).toBe("100px");
    fireEvent.focus(handle);
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(root.style.getPropertyValue("--dt-col-score")).toBe("108px");
    fireEvent.keyDown(handle, { key: "Escape" });
    expect(root.style.getPropertyValue("--dt-col-score")).toBe("100px");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Enter" });
    fireEvent.doubleClick(handle);
    expect(root.style.getPropertyValue("--dt-col-score")).toBe("100px");
  });

  it("keeps selection and action cell clicks out of row navigation", () => {
    const onAction = vi.fn();
    const onRowClick = vi.fn();
    const onSelectionChange = vi.fn();
    const interactiveColumns: readonly DataTableColumn<Row>[] = [
      { accessorKey: "name", header: "Name", size: 160 },
      {
        cell: () => (
          <button onClick={onAction} type="button">
            Run action
          </button>
        ),
        header: "Actions",
        id: "actions",
        meta: { lockResize: true },
        size: 80,
      },
    ];
    render(
      <DataTable
        ariaLabel="Interactive rows"
        columns={interactiveColumns}
        id="interactive-unit-table"
        onRowClick={onRowClick}
        onSelectionChange={onSelectionChange}
        onSortingChange={vi.fn()}
        rows={[{ id: "a", name: "Alpha", score: 2 }]}
        selection={new Set()}
        sorting={null}
      />,
    );

    const checkbox = screen.getByRole("checkbox", { name: "Select Alpha" });
    fireEvent.click(checkbox.closest('[role="cell"]') as HTMLElement);
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Run action" }));

    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["a"]));
    expect(onAction).toHaveBeenCalledOnce();
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
