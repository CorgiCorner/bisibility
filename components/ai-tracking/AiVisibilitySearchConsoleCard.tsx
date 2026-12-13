"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CompactBadge } from "@/components/ui/Pill";
import { Tooltip } from "@/components/ui/Tooltip";
import type { AiVisibilitySearchConsoleContext } from "@/lib/ai-tracking/search-console-context";
import { asProjectRef, searchConsolePath } from "@/lib/routing/app-path";
import { dateFromKey } from "@/lib/search-insights/dates";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

export function AiVisibilitySearchConsoleCard({
  context,
  projectId,
}: Readonly<{ context: AiVisibilitySearchConsoleContext; projectId: string }>) {
  const t = useTranslations("projectAiTracking.searchConsole");
  const format = useFormatter();
  const metrics = useTranslations("shared.aiSearch");
  const window = context.status === "not_connected" ? undefined : context.window;
  const period =
    window &&
    format.dateTimeRange(dateFromKey(window.start), dateFromKey(window.end), {
      dateStyle: "medium",
      timeZone: "UTC",
    });
  const href = `${searchConsolePath(asProjectRef(projectId))}?tab=ai-search`;
  const connected = context.status !== "not_connected";
  return (
    <Card component="section" aria-label={t("title")} size="sm" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-ui-body font-semibold">{t("title")}</h2>
            {context.status !== "not_connected" && context.propertyLabel ? (
              <CompactBadge className="min-w-0 max-w-full">
                <span className="truncate" title={context.propertyLabel}>
                  {context.propertyLabel}
                </span>
              </CompactBadge>
            ) : null}
          </div>
          <p className="m-0 text-ui-caption text-fg-muted">
            {t(connected ? "overviewCaption" : "connectHint")}
          </p>
          {period ? <p className="m-0 text-ui-caption text-fg-muted">{period}</p> : null}
        </div>
        <Button component={Link} href={href} size="sm" variant="secondary">
          {t(connected ? "open" : "connect")}
        </Button>
      </div>
      {context.status === "waiting" ? (
        <p className="m-0 text-ui-caption text-fg-muted">{t("waiting")}</p>
      ) : null}
      {context.status === "ready" ? (
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label={t("clicks")} value={format.number(context.clicks)} />
          <Metric label={t("impressions")} value={format.number(context.impressions)} />
          <Metric
            label={metrics("ctr")}
            value={
              context.ctr === null
                ? t("unavailable")
                : format.number(context.ctr, { maximumFractionDigits: 2, style: "percent" })
            }
          />
          <Metric
            label={
              <Tooltip content={t("shareDescription")} semantics="description">
                <span>{t("share")}</span>
              </Tooltip>
            }
            value={
              context.shareOfWebClicks === null
                ? t("unavailable")
                : format.number(context.shareOfWebClicks, {
                    maximumFractionDigits: 1,
                    style: "percent",
                  })
            }
          />
        </dl>
      ) : null}
    </Card>
  );
}

function Metric({ label, value }: Readonly<{ label: ReactNode; value: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-ui-caption text-fg-muted">{label}</dt>
      <dd className="m-0 text-ui-body font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
