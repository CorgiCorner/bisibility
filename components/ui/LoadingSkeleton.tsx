import {
  dataTableHeaderHeight,
  dataTableRowHeight,
} from "@/components/ui/data-table/data-table-density";
import {
  computeSkeletonTableLayout,
  DATA_TABLE_SELECTION_COLUMN_ID,
} from "@/components/ui/data-table/data-table-sizing";
import type { DataTableDensity } from "@/components/ui/data-table/data-table-types";
import { cn } from "@/lib/ui/cn";
import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";

const RADIUS_CLASS = {
  control: "rounded-control",
  card: "rounded-card",
  full: "rounded-full",
} as const;

export type SkeletonRadius = keyof typeof RADIUS_CLASS;

/** Single animated placeholder bar aligned to semantic surface tokens and radii. */
export function SkeletonBar({
  tone = "default",
  radius = "control",
  className,
  ...props
}: Readonly<
  {
    tone?: "default" | "header";
    radius?: SkeletonRadius;
    className?: string;
  } & Omit<ComponentPropsWithoutRef<"span">, "children">
>) {
  return (
    <span
      className={cn(
        "block max-w-full motion-safe:animate-pulse",
        tone === "header" ? "bg-border" : "bg-bg-sunken",
        RADIUS_CLASS[radius],
        className,
      )}
      {...props}
    />
  );
}

/**
 * Accessible loading container separating sibling `role="status"`, `aria-busy`, and `aria-hidden`.
 * Keeping `role="status"` outside `[aria-busy="true"]` lets screen readers announce immediately.
 */
export function LoadingRegion({
  label,
  statusText,
  className,
  contentClassName,
  children,
}: Readonly<{
  label?: string;
  statusText?: string;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}>) {
  const announcement = statusText ?? label;
  return (
    <>
      {announcement ? (
        <span role="status" className="sr-only">
          {announcement}
        </span>
      ) : null}
      <div
        role={label ? "region" : undefined}
        aria-label={label}
        aria-busy="true"
        className={cn("min-w-0", className)}
      >
        <div aria-hidden="true" className={cn("min-w-0", contentClassName)} inert>
          {children}
        </div>
      </div>
    </>
  );
}

const DEFAULT_HEADER_WIDTHS = ["w-36", "w-24", "w-20", "w-20", "w-24"] as const;
const DEFAULT_ALT_CELL_WIDTHS = ["w-[72%]", "w-[58%]"] as const;

export interface SkeletonTableColumnSpec {
  id?: string;
  size: number;
  minSize?: number;
  maxSize?: number;
  flex?: number;
  align?: "start" | "end";
  hideHeader?: boolean;
  pin?: "left" | "right";
}

export function observeSkeletonWidth(
  node: HTMLElement | null,
  onWidth: (width: number) => void,
): (() => void) | undefined {
  if (!node) return undefined;
  const update = () => {
    const next = Math.round(node.clientWidth);
    if (next > 0) onWidth(next);
  };
  update();
  if (typeof ResizeObserver === "undefined") return undefined;
  const observer = new ResizeObserver(update);
  observer.observe(node);
  return () => observer.disconnect();
}

function skeletonCellClassName(
  colIndex: number,
  columnCount: number,
  edgePadding: boolean,
  spec?: SkeletonTableColumnSpec,
): string {
  const padding = !edgePadding
    ? "px-3"
    : columnCount <= 1
      ? "px-4"
      : colIndex === 0
        ? "pl-4 pr-3"
        : colIndex === columnCount - 1
          ? "pl-3 pr-4"
          : "px-3";
  return cn(
    "min-w-0",
    spec
      ? cn("flex shrink-0 items-center overflow-hidden", padding)
      : colIndex === 0
        ? "flex-[2]"
        : "flex-1",
    spec?.align === "end" && "justify-end",
    spec?.pin && "self-stretch bg-bg-elev",
  );
}

type SkeletonTableFrameProps = Readonly<{
  columns?: number;
  rows?: number;
  density?: DataTableDensity;
  columnWidths?: readonly string[];
  headerRowWidths?: readonly string[];
  columnSpecs?: readonly SkeletonTableColumnSpec[];
  columnSizing?: Record<string, number>;
  containerWidth?: number;
  edgePadding?: boolean;
  scrollRef?: Ref<HTMLDivElement>;
  headerTopBorder?: boolean;
  showRowSubtitle?: boolean;
  bordered?: boolean;
  pagination?: boolean;
  className?: string;
}>;

/** Shared table skeleton matching settled DataTable header, density row cadence, and pagination. */
export function SkeletonTableFrame(props: SkeletonTableFrameProps) {
  const {
    columns = 5,
    rows = 6,
    density = "standard",
    columnWidths,
    headerRowWidths,
    columnSpecs,
    columnSizing = {},
    containerWidth = 0,
    edgePadding = false,
    scrollRef,
    headerTopBorder = false,
    showRowSubtitle = false,
    bordered = true,
    pagination = false,
    className,
  } = props;
  const columnCount = columnSpecs ? columnSpecs.length : columns;
  const cols = Array.from({ length: columnCount }, (_, index) => index);
  const rowIndices = Array.from({ length: rows }, (_, index) => index);
  const rowHeight = dataTableRowHeight(density);
  const { totalBaseWidth, cellStyle } = computeSkeletonTableLayout(
    columnSpecs,
    containerWidth,
    columnSizing,
  );
  const rowGapClass = columnSpecs ? undefined : "gap-4 px-4";
  const primaryColIndex = columnSpecs?.[0]?.id === DATA_TABLE_SELECTION_COLUMN_ID ? 1 : 0;
  const cellProps = (i: number, spec?: SkeletonTableColumnSpec) => ({
    className: skeletonCellClassName(i, columnCount, edgePadding, spec),
    "data-pinned": spec?.pin,
    style: cellStyle(i),
  });
  const tableContent = (
    <>
      <div
        className={cn(
          "flex items-center border-border bg-table-header-bg",
          rowGapClass,
          headerTopBorder ? "border-y" : "border-b",
        )}
        style={{ height: dataTableHeaderHeight }}
      >
        {cols.map((colIndex) => {
          const colSpec = columnSpecs?.[colIndex];
          const barClass =
            colSpec?.id === DATA_TABLE_SELECTION_COLUMN_ID
              ? "h-4 w-4"
              : cn(
                  "h-3",
                  headerRowWidths?.[colIndex] ??
                    DEFAULT_HEADER_WIDTHS[colIndex % DEFAULT_HEADER_WIDTHS.length],
                );
          return (
            <div key={colIndex} {...cellProps(colIndex, colSpec)}>
              {colSpec?.hideHeader ? null : <SkeletonBar tone="header" className={barClass} />}
            </div>
          );
        })}
      </div>
      <div data-skeleton-rows="">
        {rowIndices.map((rowIndex) => (
          <div
            key={rowIndex}
            className={cn(
              "flex items-center border-b border-border-soft last:border-b-0",
              rowGapClass,
              showRowSubtitle ? (density === "compact" ? "py-2" : "py-3") : undefined,
            )}
            style={
              showRowSubtitle && density !== "compact"
                ? { minHeight: rowHeight }
                : { height: rowHeight }
            }
          >
            {cols.map((colIndex) => {
              const spec = columnSpecs?.[colIndex];
              const isSel = spec?.id === DATA_TABLE_SELECTION_COLUMN_ID;
              const isPrimary = colIndex === primaryColIndex;
              const barClass = isSel
                ? "h-4 w-4"
                : cn(
                    isPrimary && density !== "compact" ? "h-4" : "h-3.5",
                    columnWidths?.[colIndex] ?? DEFAULT_ALT_CELL_WIDTHS[rowIndex % 2],
                  );
              return (
                <div key={colIndex} {...cellProps(colIndex, spec)}>
                  <div
                    className={cn(
                      "grid w-full",
                      density === "compact" ? "gap-1" : "gap-1.5",
                      spec?.align === "end" && "justify-items-end",
                    )}
                  >
                    <SkeletonBar className={barClass} />
                    {showRowSubtitle && isPrimary ? <SkeletonBar className="h-3 w-36" /> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
  return (
    <div
      className={cn(
        "overflow-hidden bg-bg-elev",
        bordered ? "rounded-card border border-border" : undefined,
        className,
      )}
      data-density={density}
    >
      {totalBaseWidth !== undefined ? (
        <div className="min-w-0 overflow-x-auto" data-skeleton-scroll="" inert ref={scrollRef}>
          <div style={{ minWidth: totalBaseWidth }}>{tableContent}</div>
        </div>
      ) : (
        tableContent
      )}
      {pagination ? (
        <div
          className="flex min-h-[52px] flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border px-4 py-2.5"
          data-skeleton-pagination=""
        >
          <SkeletonBar className="h-8.5 w-20" />
          <SkeletonBar className="h-3.5 w-24" />
          <div className="flex gap-1">
            <SkeletonBar className="size-7.5" />
            <SkeletonBar className="size-7.5" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
