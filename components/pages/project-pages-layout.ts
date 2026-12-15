import {
  DATA_TABLE_SELECTION_COLUMN_ID,
  type DataTableSizeInput,
} from "@/components/ui/data-table/data-table-sizing";
import type { ProjectPagesTabId } from "@/lib/pages/tabs";

export const projectPagesLayoutClassName =
  "flex min-w-0 max-w-full flex-col gap-3 overflow-x-hidden";

export const projectPagesBlocks = {
  all: ["tabs", "toolbar", "sources", "aiFilters", "table"],
  "by-tag": ["tabs", "lead", "table"],
  compare: ["tabs", "filters", "chart"],
  "existing-vs-new": ["tabs", "controls", "chart", "table"],
} as const satisfies Record<ProjectPagesTabId, readonly string[]>;

export type ProjectPageSkeletonColumnSpec = DataTableSizeInput & {
  align?: "start" | "end";
  pin?: "left" | "right";
  size: number;
};

/** 44px pinned selection column present when editable (1960px editable vs 1916px read-only). */
export const PROJECT_PAGES_SELECTION_COLUMN_SPEC = {
  id: DATA_TABLE_SELECTION_COLUMN_ID,
  maxSize: 44,
  minSize: 44,
  pin: "left",
  size: 44,
} as const satisfies ProjectPageSkeletonColumnSpec;

export const PROJECT_PAGES_ALL_COLUMN_SPECS = [
  { flex: 1, id: "path", minSize: 180, size: 240 },
  { id: "tags", minSize: 140, size: 180 },
  { id: "sitemap", minSize: 168, size: 176 },
  { id: "index", minSize: 140, size: 156 },
  { id: "cwv", minSize: 120, size: 132 },
  { align: "end", id: "clicks", minSize: 88, size: 96 },
  { align: "end", id: "impressions", minSize: 88, size: 96 },
  { align: "end", id: "position", minSize: 88, size: 96 },
  { align: "end", id: "aiClicks", minSize: 88, size: 108 },
  { align: "end", id: "aiImpressions", minSize: 88, size: 144 },
  { align: "end", id: "aiCtr", minSize: 88, size: 108 },
  { align: "end", id: "sessions", minSize: 88, size: 96 },
  { align: "end", id: "conversions", minSize: 88, size: 96 },
  { align: "end", id: "keywords", minSize: 88, size: 96 },
  { align: "end", id: "aiCitations", minSize: 88, size: 96 },
] as const satisfies readonly ProjectPageSkeletonColumnSpec[];

export const PROJECT_PAGES_ALL_EDITABLE_COLUMN_SPECS = [
  PROJECT_PAGES_SELECTION_COLUMN_SPEC,
  ...PROJECT_PAGES_ALL_COLUMN_SPECS,
] as const satisfies readonly ProjectPageSkeletonColumnSpec[];

export const PROJECT_PAGES_BY_TAG_COLUMN_SPECS = [
  { flex: 1, id: "tag", minSize: 140, size: 180 },
  { flex: 1, id: "rule", minSize: 140, size: 180 },
  { id: "type", size: 140 },
  { align: "end", id: "pages", size: 96 },
  { align: "end", id: "keywords", size: 110 },
  { id: "actions", maxSize: 240, minSize: 240, size: 240 },
] as const satisfies readonly ProjectPageSkeletonColumnSpec[];

export const PROJECT_PAGES_EXISTING_COLUMN_SPECS = [
  { flex: 1, id: "tag", minSize: 140, size: 180 },
  { align: "end", id: "existing", size: 110 },
  { align: "end", id: "fresh", size: 96 },
  { align: "end", id: "existingValue", size: 140 },
  { align: "end", id: "freshValue", size: 130 },
  { align: "end", id: "share", size: 140 },
] as const satisfies readonly ProjectPageSkeletonColumnSpec[];
