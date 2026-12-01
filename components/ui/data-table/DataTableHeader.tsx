"use client";

import { IconButton } from "@/components/ui/IconButton";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { TableSortButton } from "@/components/ui/TableSortButton";
import {
  tableHeaderClassName,
  tableHeaderFrameBorderClassName,
} from "@/components/ui/table-header-styles";
import { cn } from "@/lib/ui/cn";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { flexRender, type Header, type Table } from "@tanstack/react-table";
import { useTranslations } from "next-intl";
import { type CSSProperties, useId, useState } from "react";
import { DataTableResizeHandle } from "./DataTableResizeHandle";
import { DataTableSelectionCheckbox } from "./DataTableSelectionCheckbox";
import { dataTablePinnedEdge, dataTablePinnedStyle } from "./data-table-pinning";
import {
  dataTableHeaderSelectionState,
  toggleDataTablePageSelection,
} from "./data-table-selection";
import { dataTableColumnBoxStyle, dataTableColumnWidthVariable } from "./data-table-sizing";
import { dataTableHeaderCellClassName, dataTablePinnedEdgeClassName } from "./data-table-styles";
import type { DataTableColumn, DataTableRowBase, DataTableSort } from "./data-table-types";
import { DATA_TABLE_SELECTION_COLUMN_ID } from "./use-data-table";
import { useDataTableColumnReorder } from "./use-data-table-column-reorder";

type DataTableHeaderProps<TRow extends DataTableRowBase> = {
  bordered: boolean;
  hasBody: boolean;
  onColumnOrderChange?: (next: readonly string[]) => void;
  onSelectionChange?: (next: ReadonlySet<string>) => void;
  onSortingChange: (sort: DataTableSort | null) => void;
  pending: boolean;
  rows: readonly TRow[];
  scrollElement: HTMLElement | null;
  selectable?: (row: TRow) => boolean;
  selection?: ReadonlySet<string>;
  sorting: DataTableSort | null;
  sourceSizing: Record<string, number>;
  table: Table<TRow>;
};

function headerLabel<TRow extends DataTableRowBase>(header: Header<TRow, unknown>): string {
  const definition = header.column.columnDef as DataTableColumn<TRow>;
  if (definition.meta?.title) return definition.meta.title;
  if (typeof definition.header === "string") return definition.header;
  return header.column.id;
}

export function DataTableHeader<TRow extends DataTableRowBase>({
  bordered,
  hasBody,
  onColumnOrderChange,
  onSelectionChange,
  onSortingChange,
  pending,
  rows,
  scrollElement,
  selectable,
  selection,
  sorting,
  sourceSizing,
  table,
}: Readonly<DataTableHeaderProps<TRow>>) {
  const t = useTranslations("shared.controls.dataTable");
  const labelPrefix = useId();
  const headerGroup = table.getHeaderGroups().at(-1);
  const headerSelection = dataTableHeaderSelectionState(rows, selection ?? new Set(), selectable);
  const leftColumnCount = table.getLeftVisibleLeafColumns().length;
  const [announcement, setAnnouncement] = useState("");
  const movable = onColumnOrderChange
    ? (headerGroup?.headers.flatMap(({ column, isPlaceholder }) =>
        isPlaceholder || column.getIsPinned() || column.id === DATA_TABLE_SELECTION_COLUMN_ID
          ? []
          : [column.id],
      ) ?? [])
    : [];
  const reorder = useDataTableColumnReorder({
    order: onColumnOrderChange
      ? table.getState().columnOrder.filter((id) => id !== DATA_TABLE_SELECTION_COLUMN_ID)
      : [],
    movable,
    disabled: pending,
    scrollElement,
    onChange:
      onColumnOrderChange &&
      ((next, id, index) => {
        onColumnOrderChange(next);
        const header = headerGroup?.headers.find(({ column }) => column.id === id);
        if (header)
          setAnnouncement(
            t("columnMoved", {
              column: headerLabel(header),
              position: leftColumnCount + index + 1,
            }),
          );
      }),
  });
  if (!headerGroup) return null;
  return (
    <>
      {onColumnOrderChange ? (
        <span className="sr-only" role="status">
          {announcement}
        </span>
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: Virtualized rows require a div-based ARIA rowgroup. */}
      <div className="sticky top-0 z-10 block bg-bg-elev" role="rowgroup">
        {/* biome-ignore lint/a11y/useSemanticElements: Virtualized rows require a div-based ARIA row. */}
        <div
          className={cn(
            tableHeaderClassName,
            "flex h-[42px] w-full min-w-full font-semibold",
            bordered && tableHeaderFrameBorderClassName,
            // With no body, the table frame or adjacent footer owns the lower boundary.
            !hasBody && "border-b-0",
          )}
          ref={reorder.dropArea}
          role="row"
          tabIndex={-1}
        >
          {headerGroup.headers.map((header, index) => {
            const definition = header.column.columnDef as DataTableColumn<TRow>;
            const label = headerLabel(header);
            const labelId = `${labelPrefix}-${index}`;
            const edge = dataTablePinnedEdge(header.column, leftColumnCount);
            const width = `var(${dataTableColumnWidthVariable(header.column.id)})`;
            const style: CSSProperties = {
              ...dataTablePinnedStyle(header.column),
              ...dataTableColumnBoxStyle(width, definition.meta?.flex ?? 0),
              backgroundColor: header.column.getIsPinned() ? "var(--bg-elev)" : undefined,
            };
            const content = header.isPlaceholder ? null : typeof header.column.columnDef.header ===
              "string" ? (
              <span data-replay-label>{header.column.columnDef.header}</span>
            ) : (
              flexRender(header.column.columnDef.header, header.getContext())
            );
            const sortable = header.column.getCanSort();
            const canMove =
              Boolean(onColumnOrderChange) &&
              movable.length > 1 &&
              movable.includes(header.column.id);
            const moving = reorder.preview?.id === header.column.id;
            const drop =
              reorder.preview?.target?.id === header.column.id ? reorder.preview.target : null;
            return (
              // biome-ignore lint/a11y/useSemanticElements: Virtualized rows require div-based ARIA column headers.
              <div
                aria-label={
                  header.column.id === DATA_TABLE_SELECTION_COLUMN_ID
                    ? t("selectVisibleRows")
                    : undefined
                }
                aria-labelledby={
                  header.column.id === DATA_TABLE_SELECTION_COLUMN_ID ? undefined : labelId
                }
                aria-sort={
                  sortable
                    ? sorting?.field === (definition.meta?.sortField ?? header.column.id)
                      ? sorting.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                    : undefined
                }
                className={cn(
                  dataTableHeaderCellClassName,
                  (canMove || definition.meta?.headerHelp) && "gap-1",
                  definition.meta?.align === "end" && "justify-end text-right tabular-nums",
                  edge && dataTablePinnedEdgeClassName[edge],
                )}
                data-column-id={header.column.id}
                data-drop-edge={drop ? (drop.after ? "after" : "before") : undefined}
                data-pin-edge={edge}
                key={header.id}
                role="columnheader"
                style={style}
                tabIndex={-1}
                title={definition.meta?.title}
              >
                {moving || drop ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0.5 -z-10 rounded-sm bg-accent-soft"
                  />
                ) : null}
                {canMove ? (
                  <IconButton
                    {...reorder.handleProps(header.column.id)}
                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                    aria-label={t("reorderColumn", { column: label })}
                    className="-ml-2 shrink-0 touch-none cursor-grab rounded-sm text-fg-muted active:cursor-grabbing"
                    disabled={pending}
                    size="small"
                    title={t("reorderInstructions")}
                  >
                    <DotsSixVerticalIcon aria-hidden size={13} weight="regular" />
                  </IconButton>
                ) : null}
                {header.column.id === DATA_TABLE_SELECTION_COLUMN_ID ? (
                  <DataTableSelectionCheckbox
                    {...headerSelection}
                    ariaLabel={t("selectVisibleRows")}
                    onChange={
                      onSelectionChange
                        ? (checked) =>
                            onSelectionChange(
                              toggleDataTablePageSelection(
                                rows,
                                selection ?? new Set(),
                                checked,
                                selectable,
                              ),
                            )
                        : undefined
                    }
                  />
                ) : sortable ? (
                  <TableSortButton
                    field={definition.meta?.sortField ?? header.column.id}
                    descendingFirst={Boolean(definition.sortDescFirst)}
                    align={definition.meta?.align}
                    label={label}
                    labelId={labelId}
                    onSortingChange={onSortingChange}
                    sorting={sorting}
                  >
                    {content}
                  </TableSortButton>
                ) : (
                  <span className="truncate" id={labelId}>
                    {content}
                  </span>
                )}
                {definition.meta?.headerHelp ? (
                  <InfoTooltip size="label" text={definition.meta.headerHelp} />
                ) : null}
                {drop ? (
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-y-2 w-0.5 rounded-sm bg-accent-solid",
                      drop.after ? "right-0.5" : "left-0.5",
                    )}
                  />
                ) : null}
                {header.column.getCanResize() ? (
                  <DataTableResizeHandle
                    header={header}
                    label={label}
                    userSize={sourceSizing[header.column.id]}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
