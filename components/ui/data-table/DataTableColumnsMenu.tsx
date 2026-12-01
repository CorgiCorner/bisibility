"use client";

import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Menu } from "@/components/ui/Menu";
import { MenuItem } from "@/components/ui/MenuItem";
import { menuSelectPaperStyle } from "@/components/ui/menu-select-support";
import { Popup } from "@/components/ui/Popup";
import { toolbarControlClassName } from "@/components/ui/toolbar-control-styles";
import { cn } from "@/lib/ui/cn";
import { ArrowCounterClockwiseIcon as ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { EyeIcon as Eye } from "@phosphor-icons/react/dist/csr/Eye";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DataTableSelectionCheckbox } from "./DataTableSelectionCheckbox";
import { resolveDataTableColumnOrder } from "./data-table-column-order";
import { useDataTableLayout } from "./data-table-layout-store";
import { dataTableColumnId } from "./data-table-model";
import type {
  DataTableColumn,
  DataTableColumnsMenuProps,
  DataTableRowBase,
} from "./data-table-types";
import { useDataTableColumnReorder } from "./use-data-table-column-reorder";

function columnLabel<TRow extends DataTableRowBase>(
  column: DataTableColumn<TRow>,
  fallback: string,
): string {
  if (column.meta?.title) return column.meta.title;
  if (typeof column.header === "string") return column.header;
  return dataTableColumnId(column) ?? fallback;
}

export function DataTableColumnsMenu<TRow extends DataTableRowBase>({
  ariaLabel,
  columnOrder,
  columnSizing,
  columnVisibility,
  footerContent,
  columns,
  id,
  onColumnOrderChange,
  onColumnSizingChange,
  onColumnVisibilityChange,
}: Readonly<DataTableColumnsMenuProps<TRow>>) {
  const t = useTranslations("shared.controls.dataTable");
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const columnsLabel = ariaLabel ?? t("columns");
  const layout = useDataTableLayout(id);
  const visibility = columnVisibility ?? layout.columnVisibility;
  const order = resolveDataTableColumnOrder(columns, columnOrder);
  const definitions = new Map(
    columns.flatMap((column) => {
      const columnId = dataTableColumnId(column);
      return columnId ? [[columnId, column] as const] : [];
    }),
  );
  const toggleable = order.flatMap((id) => {
    const column = definitions.get(id);
    return column && !column.meta?.lockVisible ? [{ column, id }] : [];
  });
  const movable = toggleable.filter(({ column }) => !column.meta?.pin).map(({ id }) => id);
  const popup = Boolean(onColumnOrderChange || footerContent);
  const [announcement, setAnnouncement] = useState("");
  const reorder = useDataTableColumnReorder({
    axis: "vertical",
    order,
    movable,
    disabled: !anchorEl,
    scrollElement: null,
    onChange:
      onColumnOrderChange &&
      ((next, id, index) => {
        onColumnOrderChange(next);
        const column = definitions.get(id);
        if (column)
          setAnnouncement(
            t("columnMoved", { column: columnLabel(column, t("column")), position: index + 1 }),
          );
      }),
  });

  function setVisibility(next: Record<string, boolean>) {
    if (columnVisibility === undefined) layout.setColumnVisibility(next);
    onColumnVisibilityChange?.(next);
  }

  function reset() {
    layout.reset();
    if (columnVisibility !== undefined) onColumnVisibilityChange?.({});
    if (columnSizing !== undefined) onColumnSizingChange?.({});
    onColumnOrderChange?.([]);
    setAnchorEl(null);
  }

  return (
    <>
      <Button
        aria-controls={anchorEl ? `${id}-columns-menu` : undefined}
        aria-expanded={Boolean(anchorEl)}
        aria-haspopup={popup ? "dialog" : "menu"}
        aria-label={columnsLabel}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        size="sm"
        className={toolbarControlClassName}
        startIcon={<Eye aria-hidden size={15} weight="regular" />}
        style={{ fontWeight: 400 }}
        variant="outline"
      >
        {columnsLabel}
      </Button>
      {popup ? (
        <Popup
          anchorEl={anchorEl}
          id={`${id}-columns-menu`}
          aria-label={columnsLabel}
          onClose={() => setAnchorEl(null)}
          open={Boolean(anchorEl)}
          contentProps={{
            className: "w-80",
            style: { ...menuSelectPaperStyle, minWidth: 210, maxWidth: "calc(100vw - 32px)" },
          }}
        >
          <p className="px-2 py-1.5 font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-muted">
            {t("toggleColumns")}
          </p>
          {onColumnOrderChange ? (
            <span className="sr-only" role="status">
              {announcement}
            </span>
          ) : null}
          <div
            ref={reorder.dropArea}
            className="max-h-[min(18rem,45dvh)] space-y-1 overflow-y-auto"
          >
            {toggleable.map(({ column, id: columnId }) => {
              const label = columnLabel(column, t("column"));
              const checked = visibility[columnId] !== false;
              const canMove =
                onColumnOrderChange && movable.length > 1 && movable.includes(columnId);
              const drop = reorder.preview?.target?.id === columnId ? reorder.preview.target : null;
              return (
                <div
                  key={columnId}
                  className={cn(
                    "relative flex min-h-9 min-w-0 items-center rounded-sm pr-1 hover:bg-bg-inset",
                    (drop || reorder.preview?.id === columnId) && "bg-accent-soft",
                  )}
                  data-column-id={columnId}
                  data-drop-edge={drop ? (drop.after ? "after" : "before") : undefined}
                >
                  <Checkbox
                    checked={checked}
                    label={label}
                    aria-label={t(checked ? "hideColumn" : "showColumn", { column: label })}
                    containerClassName="min-h-9 min-w-0 flex-1 items-center px-2 py-1.5"
                    controlClassName="mt-0"
                    labelClassName="text-xs font-normal"
                    onChange={(event) =>
                      setVisibility({ ...visibility, [columnId]: event.currentTarget.checked })
                    }
                  />
                  {canMove ? (
                    <IconButton
                      {...reorder.handleProps(columnId)}
                      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                      aria-label={t("reorderColumn", { column: label })}
                      className="shrink-0 touch-none cursor-grab rounded-sm text-fg-muted active:cursor-grabbing"
                      size="small"
                      title={t("reorderListInstructions")}
                    >
                      <DotsSixVerticalIcon size={15} aria-hidden weight="regular" />
                    </IconButton>
                  ) : null}
                  {drop ? (
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute inset-x-1 h-0.5 rounded-sm bg-accent-solid",
                        drop.after ? "bottom-0" : "top-0",
                      )}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="-mx-1.5 mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border px-1.5 pt-2">
            {footerContent}
            <Button
              variant="ghost"
              size="sm"
              onClick={reset}
              startIcon={<ArrowCounterClockwise aria-hidden size={15} weight="regular" />}
            >
              {t("resetLayout")}
            </Button>
          </div>
        </Popup>
      ) : (
        <Menu
          anchorEl={anchorEl}
          id={`${id}-columns-menu`}
          onClose={() => setAnchorEl(null)}
          open={Boolean(anchorEl)}
          listProps={{ "aria-label": columnsLabel, style: { padding: 0 } }}
          contentProps={{ style: { ...menuSelectPaperStyle, minWidth: 210 } }}
        >
          <div className="px-2 py-1.5 font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-muted">
            {t("toggleColumns")}
          </div>
          {toggleable.map(({ column, id: columnId }) => {
            const label = columnLabel(column, t("column"));
            const checked = visibility[columnId] !== false;
            return (
              <MenuItem
                key={columnId}
                onClick={() => setVisibility({ ...visibility, [columnId]: !checked })}
                style={{ alignItems: "center", display: "flex", gap: "10px", minHeight: 36 }}
              >
                <DataTableSelectionCheckbox
                  ariaLabel={t(checked ? "hideColumn" : "showColumn", { column: label })}
                  checked={checked}
                  disabled={false}
                  indeterminate={false}
                  onChange={() => setVisibility({ ...visibility, [columnId]: !checked })}
                />
                {label}
              </MenuItem>
            );
          })}
          <MenuItem
            onClick={reset}
            style={{
              alignItems: "center",
              borderTop: "1px solid var(--border)",
              display: "flex",
              gap: "10px",
              marginTop: "6px",
              minHeight: 36,
              paddingTop: "8px",
            }}
          >
            <ArrowCounterClockwise aria-hidden size={15} weight="regular" />
            {t("resetLayout")}
          </MenuItem>
        </Menu>
      )}
    </>
  );
}
