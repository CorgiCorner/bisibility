import type { DataTableSizeInput } from "@/components/ui/data-table/data-table-sizing";

export type AdminSkeletonColumnSpec = DataTableSizeInput & {
  align?: "start" | "end";
  size: number;
};

export const OSS_ACCOUNTS_COLUMN_SPECS = [
  { flex: 1, id: "email", size: 240 },
  { id: "status", size: 150 },
  { id: "created", size: 150 },
  { id: "lastActive", size: 150 },
  { id: "projects", size: 150 },
] as const satisfies readonly AdminSkeletonColumnSpec[];

export const OSS_AUDIT_COLUMN_SPECS = [
  { id: "time", minSize: 156, size: 156 },
  { flex: 1, id: "actor", minSize: 152, size: 152 },
  { flex: 1, id: "action", minSize: 168, size: 168 },
  { id: "targetType", minSize: 120, size: 120 },
  { flex: 1, id: "target", minSize: 228, size: 228 },
  { id: "result", minSize: 92, size: 92 },
] as const satisfies readonly AdminSkeletonColumnSpec[];

export function instanceUsageSkeletonSpecs(projects: boolean): readonly AdminSkeletonColumnSpec[] {
  return [
    ...(projects ? [{ flex: 1, id: "project", minSize: 150, size: 170 }] : []),
    { flex: 1, id: "provider", minSize: 110, size: 130 },
    { align: "end", id: "operations", minSize: 92, size: 100 },
    { align: "end", flex: 1, id: "cost", minSize: 135, size: 150 },
    { align: "end", id: "unknown", minSize: 140, size: 155 },
    ...(projects ? [{ align: "end" as const, id: "share", minSize: 145, size: 165 }] : []),
  ];
}

export function recoveryTableColumnSpecs(
  showAccounting: boolean,
): readonly AdminSkeletonColumnSpec[] {
  return [
    { id: "select", minSize: 140, size: 140 },
    { flex: 1, id: "project", size: 224 },
    { id: "provider", size: 130 },
    { id: "send", size: 260 },
    { id: "work", size: 180 },
    ...(showAccounting ? [{ id: "accounting", size: 180 }] : []),
    { id: "classification", size: 240 },
    { id: "acceptance", size: 240 },
    { id: "incident", size: 260 },
    { id: "lookup", size: 260 },
    { id: "triage", size: 165 },
    { id: "details", size: 144 },
  ];
}

export const ADMIN_CONSUMPTION_COLUMN_SPECS = [
  { flex: 1, id: "project", minSize: 200, size: 200 },
  { flex: 1, id: "provider", minSize: 132, size: 132 },
  { align: "end", id: "checks", minSize: 104, size: 104 },
  { align: "end", id: "units", minSize: 144, size: 144 },
  { align: "end", id: "referenceCost", minSize: 140, size: 140 },
  { flex: 1, id: "share", minSize: 188, size: 188 },
] as const satisfies readonly AdminSkeletonColumnSpec[];

export const ADMIN_PROVIDER_USAGE_COLUMN_SPECS = [
  { flex: 1, id: "provider", minSize: 132, size: 132 },
  { align: "end", id: "checks", minSize: 156, size: 156 },
  { align: "end", id: "units", minSize: 144, size: 144 },
  { align: "end", id: "referenceCost", minSize: 140, size: 140 },
  { flex: 1, id: "rateBasis", minSize: 148, size: 148 },
] as const satisfies readonly AdminSkeletonColumnSpec[];
