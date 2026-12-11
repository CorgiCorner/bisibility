"use client";
import { Badge, statusLabel } from "@/components/admin/AdminPrimitives";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useFormatter, useTranslations } from "next-intl";
import { useContext } from "react";
import type { OssAdminData } from "./OssAdminViews";
import { type PreviewDestination, PreviewNavigationContext } from "./PreviewNavigationContext";

export function OverviewInstance({
  operations,
}: {
  operations: NonNullable<OssAdminData["operations"]>;
}) {
  const format = useFormatter();
  const t = useTranslations("instanceAdmin");
  const navigate = useContext(PreviewNavigationContext);
  const { data, emailAllowance } = operations;
  const ready = data.availability.rankChecks;
  const items: {
    label: string;
    destination: PreviewDestination;
    status: string;
    value?: string;
  }[] = [
    {
      label: t("worker.title"),
      destination: "Worker",
      status: data.availability.worker ? data.worker.status : "unknown",
    },
    {
      label: t("dashboard.emailAllowance.title"),
      destination: "Sending today",
      status: emailAllowance?.status === "available" ? "ok" : "unknown",
    },
    {
      label: t("dashboard.rankChecks.statusLabel"),
      destination: "Checks",
      status: ready ? "ok" : "unknown",
      value: ready ? format.number(data.rank24h.scheduled) : t("values.unavailable"),
    },
    {
      label: t("dashboard.rankChecks.failures"),
      destination: "Checks",
      status: !ready ? "unknown" : data.rank24h.failed ? "failed" : "ok",
      value: ready ? format.number(data.rank24h.failed) : t("values.unavailable"),
    },
  ];
  return (
    <section
      data-testid="oss-status"
      className="overflow-hidden rounded-card border border-border bg-bg-elev"
      aria-label={t("shell.status")}
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h3 className="m-0 text-sm font-semibold text-fg">{t("shell.status")}</h3>
      </header>
      <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
        {items.map((item) => (
          <button
            key={item.label}
            aria-label={`${item.label}: ${item.value ?? statusLabel(item.status, t)}`}
            type="button"
            className="group flex min-h-[104px] cursor-pointer flex-col justify-between gap-2 bg-bg-elev px-4 py-3.5 text-left transition-colors hover:bg-bg-subtle/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-solid"
            onClick={() => navigate(item.destination)}
          >
            <span className="flex w-full items-center justify-between gap-2 text-[11px] font-medium text-fg-muted">
              <span>{item.label}</span>
              <ArrowUpRight
                aria-hidden
                className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                size={12}
                weight="regular"
              />
            </span>
            {item.value !== undefined ? (
              <span className="flex flex-wrap items-baseline gap-2">
                <span className="text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-fg">
                  {item.value}
                </span>
                <Badge status={item.status} />
              </span>
            ) : (
              <span className="inline-flex">
                <Badge status={item.status} />
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
