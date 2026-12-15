"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

export type SiteAuditScheduleMeta = {
  cadence: string;
  maxPages: number | null;
};

function normalizedCadence(value: string | undefined): "monthly" | "off" | "weekly" {
  if (value === "weekly" || value === "monthly") return value;
  return "off";
}

export function SiteAuditMetaBar({
  allowanceMaxPages,
  cached,
  createdAt,
  maxPages,
  projectId: _projectId,
  schedule,
  target,
}: Readonly<{
  allowanceMaxPages?: number;
  cached?: boolean;
  createdAt: string;
  maxPages: number;
  projectId: string;
  schedule?: SiteAuditScheduleMeta | null;
  target: string;
}>) {
  const t = useTranslations("projectSiteAudit");
  const format = useFormatter();
  const formattedTime = format.dateTime(new Date(createdAt), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const cadence = normalizedCadence(schedule?.cadence);
  const scheduledLimit =
    cadence !== "off" && schedule?.maxPages != null
      ? allowanceMaxPages != null
        ? Math.min(schedule.maxPages, allowanceMaxPages)
        : schedule.maxPages
      : null;

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-ui-caption text-fg-muted">
      <p className="m-0 flex min-w-0 flex-wrap gap-x-2 gap-y-1">
        <span className="min-w-0 break-all font-mono text-fg">{target}</span>
        <span>{t("saved", { time: formattedTime, stored: cached ? t("stored") : "" })}</span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-bg-elev px-2.5 py-0.5 text-[11px] font-medium text-fg-muted">
          <ListNumbersIcon aria-hidden size={12} weight="regular" />
          {t("config.pageLimit", { count: maxPages })}
        </span>
        <Link
          className="inline-flex items-center gap-1 rounded-full border border-border bg-bg-elev px-2.5 py-0.5 text-[11px] font-medium text-fg-muted transition-colors hover:border-border-control-hover hover:text-fg"
          href="/app/projects"
        >
          <CalendarBlankIcon aria-hidden size={12} weight="regular" />
          {t("config.schedule", { cadence: t(`config.cadences.${cadence}`) })}
          {scheduledLimit != null ? ` · ${t("config.pageLimit", { count: scheduledLimit })}` : null}
        </Link>
      </div>
    </div>
  );
}
