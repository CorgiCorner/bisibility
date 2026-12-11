"use client";

import {
  adminProviderUsageColumns,
  adminProviderUsageRows,
} from "@/components/admin/admin-provider-table-columns";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type { InstanceAdminDashboard } from "@/lib/instance-admin/dashboard-types";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";
import { useAdminTableSort } from "./AdminTableState";

export function AdminProviderUsageTable({
  flush = false,
  usage,
}: Readonly<{
  flush?: boolean;
  usage: InstanceAdminDashboard["stats"]["providerUsage"];
}>) {
  const format = useFormatter();
  const t = useTranslations("instanceAdmin.providerUsage");
  const [sorting, setSorting] = useAdminTableSort("referenceUsage");
  const rows = useMemo(() => adminProviderUsageRows(usage), [usage]);
  const columns = useMemo(() => adminProviderUsageColumns(t, format), [format, t]);

  if (usage.length === 0) {
    return (
      <p
        className={
          flush ? "m-0 px-4 py-8 text-center text-xs text-fg-muted" : "mt-4 text-xs text-fg-muted"
        }
      >
        {t("empty")}
      </p>
    );
  }

  return (
    <div className={flush ? "" : "mt-4"}>
      <DataTable
        bordered={false}
        ariaLabel={t("tableLabel")}
        columns={columns}
        id="admin-provider-usage-table"
        layout="auto"
        onSortingChange={setSorting}
        rows={rows}
        sorting={sorting}
        sortingMode="client"
      />
      {flush ? (
        <footer className="border-t border-border bg-bg-subtle/30 px-4 py-2.5">
          <p className="m-0 text-[11px] leading-relaxed text-fg-muted">{t("note")}</p>
        </footer>
      ) : (
        <p className="mb-0 mt-2 text-[11px] leading-relaxed text-fg-muted">{t("note")}</p>
      )}
    </div>
  );
}
