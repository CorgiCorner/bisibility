"use client";

import { SectionTitle } from "@/components/ui/SectionTitle";
import type { DateDisplayContext } from "@/lib/dates/format";
import { formatDisplayDateTimeWithSeconds } from "@/lib/dates/format";
import type { InstanceAdminDashboard } from "@/lib/instance-admin/dashboard-types";
import { cn } from "@/lib/ui/cn";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

type AdminTranslations = ReturnType<typeof useTranslations<"instanceAdmin">>;

export function displayTime(
  value: string | null,
  context: DateDisplayContext,
  unavailable: string,
) {
  if (!value) return unavailable;
  return formatDisplayDateTimeWithSeconds(new Date(value), context);
}

export function duration(value: number | null, t: AdminTranslations) {
  if (value === null) return t("values.unavailable");
  if (value < 1_000) return t("duration.milliseconds", { value: Math.round(value) });
  if (value < 60_000) return t("duration.seconds", { value: value / 1_000 });
  return t("duration.minutes", { value: value / 60_000 });
}

function statusTone(status: string) {
  if (["ok", "completed", "succeeded_empty", "succeeded_with_data", "delivered"].includes(status)) {
    return "bg-green/10 text-green-text";
  }
  if (["stale", "deferred", "deferred_rate_limit", "warning"].includes(status)) {
    return "bg-yellow/10 text-yellow-text";
  }
  if (["failed", "error", "undelivered"].includes(status)) return "bg-red/10 text-red-text";
  return "bg-bg-sunken text-fg-muted";
}

export function statusLabel(status: string, t: AdminTranslations) {
  switch (status) {
    case "active":
      return t("status.active");
    case "blocked":
      return t("status.blocked");
    case "completed":
      return t("status.completed");
    case "deferred":
      return t("status.deferred");
    case "deferred_rate_limit":
      return t("status.deferredRateLimit");
    case "deactivated":
      return t("status.deactivated");
    case "delivered":
      return t("status.delivered");
    case "error":
      return t("status.error");
    case "failed":
      return t("status.failed");
    case "info":
      return t("status.info");
    case "ok":
      return t("status.ok");
    case "stale":
      return t("status.stale");
    case "succeeded_empty":
      return t("status.succeededEmpty");
    case "succeeded_with_data":
      return t("status.succeededWithData");
    case "undelivered":
      return t("status.undelivered");
    case "unknown":
      return t("status.unknown");
    case "warning":
      return t("status.warning");
    default:
      return status;
  }
}

function statusDotTone(status: string) {
  if (["ok", "completed", "succeeded_empty", "succeeded_with_data", "delivered"].includes(status)) {
    return "bg-green";
  }
  if (["stale", "deferred", "deferred_rate_limit", "warning"].includes(status)) {
    return "bg-yellow";
  }
  if (["failed", "error", "undelivered"].includes(status)) return "bg-red";
  return "bg-fg-muted";
}

export function Badge({ children, status }: Readonly<{ children?: ReactNode; status: string }>) {
  const t = useTranslations("instanceAdmin");
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium leading-4 [overflow-wrap:anywhere]",
        statusTone(status),
      )}
    >
      <span
        aria-hidden
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", statusDotTone(status))}
      />
      {children ?? statusLabel(status, t)}
    </span>
  );
}

export function Metric({
  label,
  value,
  technical = false,
  variant = "card",
}: Readonly<{
  label: string;
  value: ReactNode;
  technical?: boolean;
  variant?: "card" | "cell";
}>) {
  const format = useFormatter();
  const numericHero = !technical && typeof value === "number";
  return (
    <div
      className={
        variant === "cell"
          ? "flex min-w-0 flex-col justify-between gap-1.5 border-b border-r border-border bg-bg-elev px-3.5 py-3"
          : "flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-border bg-bg-subtle/40 px-3.5 py-3"
      }
    >
      <div className="text-[11px] font-medium leading-4 text-fg-muted">{label}</div>
      <div
        className={cn(
          "min-w-0 text-fg [overflow-wrap:anywhere]",
          numericHero
            ? "text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums"
            : "text-[13px] font-medium leading-5 tabular-nums",
        )}
      >
        {typeof value === "number" ? format.number(value) : value}
      </div>
    </div>
  );
}

export function Panel({
  children,
  description,
  id,
  title,
}: Readonly<{ children: ReactNode; description: string; id: string; title: string }>) {
  return (
    <section
      data-testid={id}
      aria-labelledby={id}
      className="min-w-0 overflow-hidden rounded-card border border-border bg-bg-elev"
    >
      <header className="border-b border-border px-4 py-3">
        <SectionTitle id={id}>{title}</SectionTitle>
        <p className="m-0 mt-0.5 max-w-4xl text-xs leading-relaxed text-fg-muted">{description}</p>
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function RankWindow({
  data,
  label,
}: Readonly<{ data: InstanceAdminDashboard["rank7d"]; label: string }>) {
  const t = useTranslations("instanceAdmin");
  return (
    <div>
      <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.05em] text-fg-muted">
        {label}
      </h3>
      <div className="mt-2.5 overflow-hidden rounded-control border border-border bg-bg-elev">
        <div className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7">
          <Metric variant="cell" label={t("rankWindow.scheduled")} value={data.scheduled} />
          <Metric variant="cell" label={t("rankWindow.succeeded")} value={data.succeeded} />
          <Metric variant="cell" label={t("rankWindow.failed")} value={data.failed} />
          <Metric variant="cell" label={t("rankWindow.deferred")} value={data.deferred} />
          <Metric variant="cell" label={t("rankWindow.stuck")} value={data.stuck} />
          <Metric
            variant="cell"
            label={t("rankWindow.lagP50")}
            value={duration(data.lagP50Ms, t)}
          />
          <Metric
            variant="cell"
            label={t("rankWindow.lagP95")}
            value={duration(data.lagP95Ms, t)}
          />
        </div>
      </div>
    </div>
  );
}
