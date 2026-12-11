"use client";
import { DataTable } from "@/components/ui/data-table/DataTable";
import { SectionTitle } from "@/components/ui/SectionTitle";
import type { InstanceUsagePeriod, InstanceUsageReport } from "@/lib/queries/instance-usage-report";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useAdminTableSort } from "./AdminTableState";
import { formatRecordedUsd } from "./admin-usage-money";
import { InstanceUsagePeriodSelect } from "./InstanceUsagePeriodSelect";
import { type InstanceUsageRow, instanceUsageColumns } from "./instance-usage-columns";

export function AdminInstanceUsage({
  report,
  period,
  projects = false,
}: Readonly<{
  report: InstanceUsageReport | null;
  period: InstanceUsagePeriod;
  projects?: boolean;
}>) {
  const t = useTranslations("instanceAdmin.instanceUsage"),
    locale = useLocale(),
    format = useFormatter();
  const [sorting, setSorting] = useAdminTableSort(projects ? "consumption" : "ledger");
  const rows: InstanceUsageRow[] = report
    ? projects
      ? report.topProjects.map((row) => ({
          ...row,
          id: JSON.stringify([row.projectId, row.provider]),
        }))
      : report.providers.map((row) => ({ ...row, id: row.provider }))
    : [];
  return (
    <section
      className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev"
      data-instance-usage-period={period}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <SectionTitle component="h3" size="sm">
            {projects ? t("topTable") : t("providerTable")}
          </SectionTitle>
          <p className="m-0 mt-0.5 text-xs text-fg-muted">{t("scope")}</p>
        </div>
        <InstanceUsagePeriodSelect period={period} />
      </header>
      {report ? (
        <>
          <div className="overflow-hidden border-b border-border bg-bg-elev">
            <dl className="m-0 -mb-px -mr-px grid grid-cols-1 sm:grid-cols-3">
              <div className="flex min-w-0 flex-col justify-between gap-1.5 border-b border-r border-border bg-bg-elev px-4 py-3.5">
                <dt className="text-[11px] font-medium text-fg-muted">{t("operations")}</dt>
                <dd className="m-0 text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg">
                  {format.number(report.totals.operations)}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col justify-between gap-1.5 border-b border-r border-border bg-bg-elev px-4 py-3.5">
                <dt className="text-[11px] font-medium text-fg-muted">{t("cost")}</dt>
                <dd
                  className={`m-0 leading-none tracking-[-0.02em] tabular-nums [overflow-wrap:anywhere] ${
                    report.totals.costUsdUnits === null
                      ? "text-sm font-medium text-fg-muted"
                      : "text-[21px] font-semibold text-fg"
                  }`}
                >
                  {report.totals.costUsdUnits === null
                    ? t("unknown")
                    : formatRecordedUsd(report.totals.costUsdUnits, locale)}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col justify-between gap-1.5 border-b border-r border-border bg-bg-elev px-4 py-3.5">
                <dt className="text-[11px] font-medium text-fg-muted">{t("unknownEntries")}</dt>
                <dd className="m-0 text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg">
                  {format.number(report.totals.unknownOperations)}
                </dd>
              </div>
            </dl>
          </div>
          <DataTable
            bordered={false}
            ariaLabel={projects ? t("topTable") : t("providerTable")}
            id={projects ? "admin-instance-top-consumption" : "admin-instance-provider-usage"}
            layout="auto"
            columns={instanceUsageColumns(t, locale, projects)}
            rows={rows}
            sorting={sorting}
            onSortingChange={setSorting}
            sortingMode="client"
            emptyState={
              <p className="m-0 px-4 py-8 text-center text-xs text-fg-muted">{t("empty")}</p>
            }
          />
          <footer className="border-t border-border bg-bg-subtle/30 px-4 py-2.5">
            <p className="m-0 text-[11px] leading-relaxed text-fg-muted">
              {projects ? t("topNote") : t("note")}
            </p>
          </footer>
        </>
      ) : (
        <p className="m-0 px-4 py-6 text-xs text-fg-muted" role="status">
          {t("unavailable")}
        </p>
      )}
    </section>
  );
}
