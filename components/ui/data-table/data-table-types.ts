import type { ReactNode } from "react";

export type DataTableRowKind = "row" | "group" | "section";

export type DataTableRowBase = {
  id: string;
  kind?: DataTableRowKind;
  subRows?: readonly DataTableRowBase[];
};

export type DataTableDensity = "compact" | "standard" | "comfortable";
export type DataTableSortDirection = "asc" | "desc";
export type DataTableSort = { direction: DataTableSortDirection; field: string };
export type DataTableColumnPinning = { left?: string[]; right?: string[] };
export type DataTablePagination = {
  page: number;
  pageSize: number;
  pageSizeOptions: readonly number[];
  rowCount: number;
};

export type DataTableColumnMeta = {
  align?: "start" | "end";
  flex?: number;
  headerHelp?: string;
  lockResize?: boolean;
  lockVisible?: boolean;
  pin?: "left" | "right";
  sortField?: string;
  sortable?: boolean | ((table: { grouped: boolean }) => boolean);
  title?: string;
};

export type DataTableColumn<TRow extends DataTableRowBase> =
  import("@tanstack/react-table").ColumnDef<TRow, unknown> & { meta?: DataTableColumnMeta };

export type DataTableLayoutControlProps = {
  columnOrder?: readonly string[];
  columnSizing?: Record<string, number>;
  columnVisibility?: Record<string, boolean>;
  onColumnSizingChange?: (next: Record<string, number>) => void;
  onColumnVisibilityChange?: (next: Record<string, boolean>) => void;
};

export type DataTableProps<TRow extends DataTableRowBase> = DataTableLayoutControlProps & {
  ariaLabel: string;
  bordered?: boolean;
  className?: string;
  columnPinning?: DataTableColumnPinning;
  columns: readonly DataTableColumn<TRow>[];
  defaultExpanded?: "none" | "all";
  density?: DataTableDensity;
  emptyState?: ReactNode;
  expanded?: ReadonlySet<string>;
  footerStart?: ReactNode;
  id: string;
  layout?: "auto" | "fill";
  measureRows?: boolean;
  onColumnOrderChange?: (next: readonly string[]) => void;
  onDensityChange?: (density: DataTableDensity) => void;
  onExpandedChange?: (next: ReadonlySet<string>) => void;
  onGroupRowClick?: (row: TRow) => void;
  onPaginationChange?: (next: { page: number; pageSize: number }) => void;
  onRowClick?: (row: TRow) => void;
  onSelectionChange?: (next: ReadonlySet<string>) => void;
  onSortingChange: (sort: DataTableSort | null) => void;
  pagination?: DataTablePagination | null;
  paginationMode?: "server" | "client";
  pending?: boolean;
  renderSection?: (row: TRow) => ReactNode;
  rowClassName?: (row: TRow) => string | undefined;
  rowClickable?: (row: TRow) => boolean;
  rowHeight?: (row: TRow) => number | undefined;
  rows: readonly TRow[];
  selectable?: (row: TRow) => boolean;
  selection?: ReadonlySet<string>;
  sorting: DataTableSort | null;
  sortingMode?: "server" | "client";
  tabIndex?: number;
};

export type DataTableColumnsMenuProps<TRow extends DataTableRowBase> =
  DataTableLayoutControlProps & {
    ariaLabel?: string;
    footerContent?: ReactNode;
    columns: readonly DataTableColumn<TRow>[];
    id: string;
    onColumnOrderChange?: (next: readonly string[]) => void;
  };

export type DataTableDensityMenuProps = {
  ariaLabel?: string;
  density: DataTableDensity;
  onDensityChange: (density: DataTableDensity) => void;
};
