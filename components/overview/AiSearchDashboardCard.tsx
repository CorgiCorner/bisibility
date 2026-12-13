"use client";

import { Card } from "@/components/ui/Card";
import { StatTile } from "@/components/ui/StatTile";
import { type ProjectRef, searchConsolePath } from "@/lib/routing/app-path";
import { dateFromKey } from "@/lib/search-insights/dates";
import { percentChange } from "@/lib/search-insights/queries/ai-search-model";
import type { AiSearchDashboardModel } from "@/lib/search-insights/queries/ai-search-summary-model";
import { useFormatter, useTranslations } from "next-intl";
import { DashboardWidgetLink } from "./DashboardWidgetLink";

const dateOptions = { dateStyle: "medium", timeZone: "UTC" } as const;

export function AiSearchDashboardCard({
  model,
  projectRef,
}: Readonly<{ model: AiSearchDashboardModel; projectRef: ProjectRef }>) {
  const t = useTranslations("shared.aiSearch");
  const layout = useTranslations("shared.dashboardLayout");
  const format = useFormatter();
  const href = `${searchConsolePath(projectRef)}?tab=ai-search`;
  const delta = (current: number, previous: number | undefined) => {
    if (previous === undefined) return undefined;
    const change = percentChange(current, previous);
    if (change === null)
      return current > 0 ? { direction: "up" as const, label: t("new") } : undefined;
    return {
      direction: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("flat" as const),
      label: format.number(change, {
        maximumFractionDigits: 1,
        signDisplay: "exceptZero",
        style: "percent",
      }),
    };
  };

  return (
    <Card>
      <h2 className="m-0 text-ui-section font-semibold">{layout("widgets.ai_search_gsc.label")}</h2>
      {model.status === "ready" ? (
        <div className="mt-2 grid gap-2">
          <p className="m-0 text-ui-caption text-fg-muted">
            {format.dateTimeRange(
              dateFromKey(model.summary.window.start),
              dateFromKey(model.summary.window.end),
              dateOptions,
            )}
            {model.previous ? <> · {t("previous")}</> : null}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <StatTile
              delta={delta(model.summary.clicks, model.previous?.clicks)}
              density="compact"
              label={t("clicks")}
              value={format.number(model.summary.clicks)}
            />
            <StatTile
              delta={delta(model.summary.impressions, model.previous?.impressions)}
              density="compact"
              label={t("impressions")}
              value={format.number(model.summary.impressions)}
            />
            <StatTile
              density="compact"
              label={t("share")}
              value={
                model.summary.shareOfWebClicks === null
                  ? t("noData")
                  : format.number(model.summary.shareOfWebClicks, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    })
              }
            />
          </div>
          {model.rising ? (
            <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2 text-ui-caption">
              <span className="text-fg-muted">{t("topRiser")}</span>
              <strong className="min-w-0 wrap-anywhere">{model.rising.page}</strong>
              <span className="tabular-nums text-green-text">
                {format.number(model.rising.change, {
                  maximumFractionDigits: 1,
                  signDisplay: "always",
                  style: "percent",
                })}
              </span>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="m-0 mt-2 text-ui-caption text-fg-muted">{t(model.status)}</p>
      )}
      <DashboardWidgetLink href={href}>{t("openReport")}</DashboardWidgetLink>
    </Card>
  );
}
