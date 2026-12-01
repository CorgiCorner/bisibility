import { dataTableColumnId } from "./data-table-model";

/** Controlled presentation order never imports another account's browser layout. */
export function resolveDataTableColumnOrder(
  columns: readonly { accessorKey?: unknown; header?: unknown; id?: string }[],
  requested?: readonly string[],
) {
  const available = columns.flatMap((column) => {
    const id = dataTableColumnId(column);
    return id ? [id] : [];
  });
  const known = new Set(available);
  return [...new Set([...(requested ?? []).filter((id) => known.has(id)), ...available])];
}

export function moveVisibleDataTableColumn(
  order: readonly string[],
  movable: readonly string[],
  source: string,
  target: string,
  after: boolean,
): string[] | null {
  const ids = new Set(movable);
  const visible = order.filter((id) => ids.has(id));
  if (source === target || !visible.includes(source) || !visible.includes(target)) return null;
  const reordered = visible.filter((id) => id !== source);
  reordered.splice(reordered.indexOf(target) + Number(after), 0, source);
  if (visible.every((id, index) => reordered[index] === id)) return null;

  // Keep the slots of hidden and pinned columns when rearranging the visible columns.
  let index = 0;
  return order.map((id) => (ids.has(id) ? reordered[index++] : id));
}
