"use client";

import { cn } from "@/lib/ui/cn";
import { type CSSProperties, useCallback, useMemo, useRef, useState } from "react";
import { DataTableBody } from "./DataTableBody";
import { DataTableFooter } from "./DataTableFooter";
import { DataTableHeader } from "./DataTableHeader";
import { useDataTableExpansion } from "./data-table-expansion";
import { useDataTableLayout } from "./data-table-layout-store";
import { dataTableRowKind, validateDataTableRows } from "./data-table-model";
import {
  DATA_TABLE_VIEWPORT_WIDTH_VARIABLE,
  DATA_TABLE_WIDTH_VARIABLE,
  dataTableColumnWidthVariable,
  dataTablePinnedOffsetVariable,
} from "./data-table-sizing";
import { dataTableRootClassName } from "./data-table-styles";
import type { DataTableProps, DataTableRowBase } from "./data-table-types";
import { useDataTable } from "./use-data-table";

type DataTableCssProperties = CSSProperties & Record<string, number | string | undefined>;

function useDataTableContainer() {
  const [containerWidth, setContainerWidth] = useState(0);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    setScrollElement(node);
    if (!node) return;
    const update = () => {
      const next = Math.round(node.clientWidth);
      if (next > 0) setContainerWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    observerRef.current = observer;
  }, []);
  return { containerWidth, ref, scrollElement };
}

export function DataTable<TRow extends DataTableRowBase>({
  ariaLabel,
  bordered = true,
  className,
  measureRows = false,
  columnPinning,
  columnOrder,
  columns,
  columnSizing,
  columnVisibility,
  defaultExpanded = "none",
  density = "standard",
  emptyState,
  expanded,
  footerStart,
  id,
  layout = "auto",
  onColumnOrderChange,
  onColumnSizingChange,
  onColumnVisibilityChange,
  onExpandedChange,
  onGroupRowClick,
  onPaginationChange,
  onRowClick,
  onSelectionChange,
  onSortingChange,
  pagination,
  paginationMode = "server",
  pending = false,
  renderSection,
  rowClassName,
  rowClickable,
  rowHeight,
  rows,
  selectable,
  selection,
  sorting,
  sortingMode = "server",
  tabIndex,
}: Readonly<DataTableProps<TRow>>) {
  useMemo(() => {
    validateDataTableRows(rows);
    if (
      process.env.NODE_ENV !== "production" &&
      !renderSection &&
      rows.some((row) => dataTableRowKind(row) === "section")
    ) {
      throw new Error("DataTable renderSection is required when rows include a section");
    }
  }, [renderSection, rows]);
  const persisted = useDataTableLayout(id);
  const expansion = useDataTableExpansion({
    defaultExpanded,
    expanded,
    onExpandedChange,
    rows,
  });
  const container = useDataTableContainer();
  const { page, rowCount, sourceSizing, table } = useDataTable({
    columnOrder,
    columnPinning,
    columns,
    columnSizing,
    columnVisibility,
    containerWidth: container.containerWidth,
    expanded: expansion.expanded,
    onColumnSizingChange,
    onColumnVisibilityChange,
    pagination,
    paginationMode,
    persistedColumnSizing: persisted.columnSizing,
    persistedColumnVisibility: persisted.columnVisibility,
    rows,
    selectable,
    selection,
    setPersistedColumnSizing: persisted.setColumnSizing,
    setPersistedColumnVisibility: persisted.setColumnVisibility,
    sorting,
    sortingMode,
  });
  const renderedRows = table.getRowModel().rows;
  const selectionRows = useMemo(() => {
    const renderedIds = new Set(renderedRows.map((row) => row.id));
    return renderedRows
      .filter((row) => !row.parentId || !renderedIds.has(row.parentId))
      .map((row) => row.original);
  }, [renderedRows]);
  const visibleColumns = table.getVisibleLeafColumns();
  const rootStyle: DataTableCssProperties = {
    [DATA_TABLE_VIEWPORT_WIDTH_VARIABLE]: container.containerWidth
      ? `${container.containerWidth}px`
      : "100%",
    [DATA_TABLE_WIDTH_VARIABLE]: `${Math.max(table.getTotalSize(), 1)}px`,
  };
  for (const column of visibleColumns) {
    rootStyle[dataTableColumnWidthVariable(column.id)] = `${column.getSize()}px`;
    const pinned = column.getIsPinned();
    if (pinned) {
      const offset = pinned === "left" ? column.getStart("left") : column.getAfter("right");
      rootStyle[dataTablePinnedOffsetVariable(column.id)] = `${offset}px`;
    }
  }
  const columnPinningState = table.getState().columnPinning;

  return (
    // biome-ignore lint/a11y/useSemanticElements: Virtualized rows require a div-based ARIA table.
    <div
      aria-busy={pending || undefined}
      aria-colcount={visibleColumns.length}
      aria-label={ariaLabel}
      aria-rowcount={rowCount}
      className={cn(
        dataTableRootClassName,
        className,
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-solid",
        // The surface drawing the border must also own its corners, even inside a clipped card.
        bordered && "overflow-hidden rounded-card",
        // Keep the header rule inside the viewport, including clipped card bodies.
        !bordered && "border-0",
        layout === "fill"
          ? "flex h-full flex-col overflow-auto"
          : rowCount > 0
            ? "overflow-x-auto"
            : undefined,
      )}
      data-bordered={bordered}
      data-layout={layout}
      data-scrolled="false"
      data-testid={id}
      onScroll={(event) => {
        event.currentTarget.dataset.scrolled =
          event.currentTarget.scrollLeft > 0 ? "true" : "false";
      }}
      ref={container.ref}
      role="table"
      style={rootStyle}
      tabIndex={tabIndex}
    >
      <div
        className={cn("w-full min-w-full shrink-0", layout === "fill" && "flex grow flex-col")}
        style={{
          minWidth: "100%",
          width: `max(100%, var(${DATA_TABLE_WIDTH_VARIABLE}))`,
        }}
      >
        <DataTableHeader
          bordered={bordered}
          hasBody={layout === "fill" || renderedRows.length > 0 || emptyState !== undefined}
          onColumnOrderChange={onColumnOrderChange}
          onSelectionChange={onSelectionChange}
          onSortingChange={onSortingChange}
          pending={pending}
          scrollElement={container.scrollElement}
          rows={selectionRows}
          selectable={selectable}
          selection={selection}
          sorting={sorting}
          sourceSizing={sourceSizing}
          table={table}
        />
        <DataTableBody
          measureRows={measureRows}
          columnDefinitions={columns}
          columnPinning={columnPinningState}
          density={density}
          emptyState={emptyState}
          layout={layout}
          onExpandedToggle={expansion.toggle}
          onGroupRowClick={onGroupRowClick}
          onRowClick={onRowClick}
          onSelectionChange={onSelectionChange}
          pending={pending}
          renderSection={renderSection}
          rootId={id}
          rowClassName={rowClassName}
          rowClickable={rowClickable}
          rowHeight={rowHeight}
          rows={renderedRows}
          scrollElement={container.scrollElement}
          selectable={selectable}
          selection={selection}
          table={table}
          visibleColumns={visibleColumns}
        />
        {layout === "fill" && renderedRows.length > 0 ? (
          // The rule is clipped when rows leave no space before the footer or frame.
          <div
            aria-hidden="true"
            className="relative min-h-0 flex-1 overflow-hidden before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-border-soft"
          />
        ) : null}
      </div>
      <DataTableFooter
        footerStart={footerStart}
        layout={layout}
        onPaginationChange={onPaginationChange}
        page={page}
        pagination={pagination}
        rowCount={rowCount}
      />
    </div>
  );
}
