"use client";

import { type ReactNode, useMemo } from "react";
import { DataTable } from "./DataTable";
import type { DataTableColumn } from "./data-table-types";

type EvidenceRow = { id: string; cells: readonly ReactNode[] };
type EvidenceHeader = string | { label: string; help?: string; size?: number };

/** Read-only evidence keeps the shared table shell and allows complete metadata to wrap. */
export function ReadOnlyDataTable({
  id,
  label,
  headers,
  rows,
  emptyState,
  fillLastColumn = false,
}: Readonly<{
  id: string;
  label: string;
  headers: readonly EvidenceHeader[];
  rows: readonly EvidenceRow[];
  emptyState?: ReactNode;
  fillLastColumn?: boolean;
}>) {
  const columns = useMemo<readonly DataTableColumn<EvidenceRow>[]>(
    () =>
      headers.map((header, index) => {
        const { label, help, size = 180 } = typeof header === "string" ? { label: header } : header;
        return {
          id: `evidence-${index}`,
          header: label,
          accessorFn: (row) => row.cells[index],
          cell: ({ row }) => (
            <div className="min-w-0 whitespace-normal break-words">{row.original.cells[index]}</div>
          ),
          enableSorting: false,
          size,
          minSize: Math.min(120, size),
          meta: {
            lockResize: true,
            lockVisible: true,
            headerHelp: help,
            ...(fillLastColumn && index === headers.length - 1 ? { flex: 1 } : {}),
          },
        };
      }),
    [headers, fillLastColumn],
  );
  return (
    <DataTable
      id={id}
      ariaLabel={label}
      bordered={false}
      emptyState={emptyState}
      columns={columns}
      rows={rows}
      sorting={null}
      onSortingChange={() => undefined}
      pagination={null}
      rowClassName={() => "h-auto! min-h-14 [&_[role=cell]]:py-3"}
    />
  );
}
