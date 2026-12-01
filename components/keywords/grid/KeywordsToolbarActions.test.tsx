import { ProjectRankTrackerMessages } from "@/components/rank-tracker/ProjectRankTrackerMessages";
import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import type { KeywordRow } from "@/lib/queries/keywords";
import { fireEvent, render as renderDom, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KeywordsToolbarActions, RankTrackerAddKeyword } from "./KeywordsToolbarActions";

function render(children: React.ReactNode) {
  return renderDom(<ProjectRankTrackerMessages>{children}</ProjectRankTrackerMessages>);
}

const columns: readonly DataTableColumn<KeywordRow>[] = [
  {
    accessorKey: "keyword",
    header: "Keyword",
    meta: { lockVisible: true, title: "Keyword" },
  },
  { accessorKey: "position", header: "Pos", meta: { title: "Position" } },
  { header: "", id: "actions", meta: { lockVisible: true } },
];
const props = {
  columnSizing: {},
  columns,
  columnVisibility: {},
  filterCount: 0,
  id: "toolbar-table",
  onColumnSizingChange: vi.fn(),
  onColumnVisibilityChange: vi.fn(),
  onDensityChange: vi.fn(),
  onOpenExport: vi.fn(),
  onOpenFilters: vi.fn(),
  onRefresh: vi.fn(),
  refreshing: false,
};

describe("KeywordsToolbarActions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the column list and density in the same Display panel", () => {
    render(<KeywordsToolbarActions {...props} density="compact" />);

    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByRole("dialog", { name: "Display" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Hide Keyword column" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Hide Position column" }));
    expect(props.onColumnVisibilityChange).toHaveBeenCalledWith({ position: false });

    const density = screen.getByRole("button", { name: "Table density" });
    expect(density).toHaveTextContent("Compact");
    fireEvent.click(density);
    fireEvent.click(screen.getByRole("menuitem", { name: "Standard" }));
    expect(props.onDensityChange).toHaveBeenCalledWith("standard");
  });

  it("exposes export and refresh under More, while Filters stays visible", () => {
    render(<KeywordsToolbarActions {...props} density="compact" filterCount={2} />);

    const filters = screen.getByRole("button", { name: "Filters" });
    expect(filters).toHaveTextContent("2");
    fireEvent.click(filters);
    expect(props.onOpenFilters).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "More table actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export" }));
    expect(props.onOpenExport).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "More table actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Refresh table" }));
    expect(props.onRefresh).toHaveBeenCalledOnce();
  });

  it("keeps keyword creation and import together without table export in their menu", () => {
    const onAdd = vi.fn(),
      onImport = vi.fn();
    render(<RankTrackerAddKeyword onAdd={onAdd} onImport={onImport} />);

    const add = screen.getByRole("button", { name: "Add keyword" });
    const options = screen.getByRole("button", { name: "Add keyword options" });
    expect(add).toHaveAttribute("data-variant", "outline");
    expect(options).toHaveAttribute("data-variant", "outline");

    fireEvent.click(add);
    expect(onAdd).toHaveBeenCalledOnce();
    expect(onImport).not.toHaveBeenCalled();
    fireEvent.click(options);
    fireEvent.click(screen.getByRole("menuitem", { name: "Import keywords" }));
    expect(onImport).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menuitem", { name: "Export" })).toBeNull();
  });
});
