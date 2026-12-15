import { Card } from "@/components/ui/Card";
import { SkeletonBar, SkeletonTableFrame } from "@/components/ui/LoadingSkeleton";
import type { ReactNode } from "react";
import {
  ChecksLoadingLayout,
  DataSourcesLoadingLayout,
  NotificationsLoadingLayout,
  StatusLoadingLayout,
  WorkerLoadingLayout,
} from "./admin-loading-operational-panels";
import {
  OSS_ACCOUNTS_COLUMN_SPECS,
  OSS_AUDIT_COLUMN_SPECS,
  recoveryTableColumnSpecs,
} from "./admin-table-specs";

type OssViewKind =
  | "status"
  | "worker"
  | "checks"
  | "data-sources"
  | "notifications"
  | "accounts"
  | "sending-today"
  | "settings"
  | "audit"
  | "tasks"
  | "features";

const OSS_ADMIN_LOADING_VIEWS_MAP = {
  Status: "status",
  Worker: "worker",
  Checks: "checks",
  "Data sources": "data-sources",
  Notifications: "notifications",
  Accounts: "accounts",
  "Sending today": "sending-today",
  Settings: "settings",
  Audit: "audit",
  Tasks: "tasks",
  Features: "features",
} as const satisfies Record<string, OssViewKind>;

export const OSS_ADMIN_LOADING_VIEWS = Object.keys(OSS_ADMIN_LOADING_VIEWS_MAP) as Array<
  keyof typeof OSS_ADMIN_LOADING_VIEWS_MAP
>;

/** Shared settings/configuration card stack placeholder. */
export function AdminSettingsCardsLayout({ rows }: Readonly<{ rows: readonly number[] }>) {
  return rows.map((rowCount, cardIndex) => (
    <Card key={cardIndex} size="lg" className="min-w-0">
      <SkeletonBar className="h-5 w-44" />
      <SkeletonBar className="mt-2 h-3 w-72" />
      <div className="mt-4 divide-y divide-border-soft border-t border-border-soft">
        {Array.from({ length: rowCount }, (_, rowIndex) => (
          <div key={rowIndex} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="grid gap-1.5">
              <SkeletonBar className="h-3.5 w-40" />
              <SkeletonBar className="h-3 w-64" />
            </div>
            <SkeletonBar className="h-8 w-28" />
          </div>
        ))}
      </div>
    </Card>
  ));
}

export function TasksLoadingLayout({
  showAccounting = false,
  filters,
}: Readonly<{ filters?: ReactNode; showAccounting?: boolean }>) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1.5">
          <SkeletonBar className="h-4 w-44" />
          <SkeletonBar className="h-3 w-56" />
        </div>
        <SkeletonBar className="h-9 w-28" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3" data-oss-tasks-summary-skeleton="">
        {Array.from({ length: 6 }, (_, item) => (
          <div key={item} className="rounded-card border border-border bg-bg-elev p-4">
            <SkeletonBar className="h-3 w-24" />
            <SkeletonBar className="mt-2 h-6 w-14" />
          </div>
        ))}
      </div>
      <div
        className="grid gap-3 rounded-card border border-border-soft bg-bg-sunken p-4 sm:grid-cols-2 xl:grid-cols-4"
        data-oss-tasks-timestamps=""
      >
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="grid gap-1.5">
            <SkeletonBar tone="header" className="h-3 w-28" />
            <SkeletonBar tone="header" className="h-4 w-24" />
          </div>
        ))}
      </div>
      <SkeletonBar className="h-3.5 w-96 max-w-full" data-tasks-safety-note="" />
      {filters ?? (
        <div className="flex flex-wrap items-center gap-3" data-oss-tasks-controls="">
          <SkeletonBar className="h-9 w-36" />
          <SkeletonBar className="h-9 w-36" />
          <SkeletonBar className="h-9 w-28" />
          <SkeletonBar className="h-3 w-36" data-oss-tasks-batch-limit="" />
        </div>
      )}
      <Card size="lg" className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SkeletonBar className="h-8.5 w-44" data-tasks-group-selector="" />
        </div>
        <SkeletonTableFrame
          columnSpecs={recoveryTableColumnSpecs(showAccounting)}
          rows={5}
          density="compact"
          showRowSubtitle
        />
      </Card>
    </>
  );
}

export function renderOssAdminLoading(view: string): ReactNode {
  const kind =
    OSS_ADMIN_LOADING_VIEWS_MAP[view as keyof typeof OSS_ADMIN_LOADING_VIEWS_MAP] ?? "settings";

  if (kind === "status") return <StatusLoadingLayout />;
  if (kind === "worker") return <WorkerLoadingLayout />;
  if (kind === "checks") return <ChecksLoadingLayout />;
  if (kind === "data-sources") return <DataSourcesLoadingLayout />;
  if (kind === "notifications") return <NotificationsLoadingLayout />;

  if (kind === "accounts") {
    return (
      <>
        <Card size="lg" className="min-w-0 space-y-3" data-oss-accounts-table-skeleton="">
          <SkeletonBar className="h-4 w-32" />
          <div className="grid gap-2">
            <SkeletonBar className="h-3.5 w-24" />
            <SkeletonBar className="h-9 w-full" />
            <SkeletonBar className="h-8 w-24" />
          </div>
          <SkeletonTableFrame
            columnSpecs={OSS_ACCOUNTS_COLUMN_SPECS}
            rows={6}
            density="standard"
            showRowSubtitle
            pagination
          />
        </Card>
        <Card size="lg" className="min-w-0 space-y-3" data-oss-account-lookup-skeleton="">
          <SkeletonBar className="h-4 w-36" />
          <div className="flex flex-wrap gap-2">
            <SkeletonBar className="h-9 min-w-[220px] flex-1" />
            <SkeletonBar className="h-9 w-28" />
          </div>
        </Card>
      </>
    );
  }

  if (kind === "audit") {
    return (
      <Card size="lg" className="min-w-0" data-oss-audit-skeleton="">
        <SkeletonBar className="h-4 w-32" />
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {[0, 1, 2, 3].map((pill) => (
            <SkeletonBar key={pill} className="h-8 w-20 shrink-0" />
          ))}
        </div>
        <div className="mt-3">
          <SkeletonTableFrame columnSpecs={OSS_AUDIT_COLUMN_SPECS} rows={6} density="standard" />
        </div>
      </Card>
    );
  }

  if (kind === "sending-today") {
    return (
      <Card size="lg" className="min-w-0 space-y-4">
        <SkeletonBar className="h-4 w-36" />
        <SkeletonBar className="h-3 w-72" />
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((col) => (
            <div key={col} className="space-y-2">
              <SkeletonBar className="h-4 w-28" />
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-4">
                  <SkeletonBar className="h-3 w-28" />
                  <SkeletonBar className="h-3 w-12" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          <SkeletonBar className="h-3 w-36" />
          <SkeletonBar className="h-3 w-32" />
        </div>
      </Card>
    );
  }

  if (kind === "tasks") {
    return <TasksLoadingLayout />;
  }

  return <AdminSettingsCardsLayout rows={kind === "features" ? [4, 3] : [3, 4]} />;
}
