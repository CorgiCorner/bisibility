"use client";

import { SearchInsightsContextCard } from "@/components/search-insights/SearchInsightsContextCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { InlineCallout } from "@/components/ui/InlineCallout";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { LoadAiSearchBreakdownAction } from "@/lib/actions/search-insights-ai";
import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import type { AiSearchOverview } from "@/lib/search-insights/queries/ai-search";
import {
  AI_SEARCH_PERIODS,
  type AiSearchPeriodDays,
} from "@/lib/search-insights/queries/ai-search-model";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AiSearchBreakdownCard } from "./AiSearchBreakdownCard";
import { AiSearchChart } from "./AiSearchChart";
import { AiSearchKpiRow } from "./AiSearchKpiRow";
import { aiSearchHref } from "./ai-search-links";

type Translate = ReturnType<typeof useTranslations<"projectSearchInsights.aiSearch">>;

export type AiSearchWorkspaceProps = {
  base: string;
  hasActiveProperty?: boolean;
  days: AiSearchPeriodDays;
  loadAction: LoadAiSearchBreakdownAction;
  /** Null when the project has no Search Console property to read. */
  overview: AiSearchOverview | null;
  pageLimit: number;
  performanceHref: string;
  projectId: string;
  property: { label: string; value: string } | null;
  propertyPicker?: ReactNode;
  query: string;
  surface: SearchInsightsAiSearchType;
  view: "active" | "archived";
};

function surfaceLabel(t: Translate, surface: SearchInsightsAiSearchType) {
  switch (surface) {
    case "discover":
      return t("surfaceDiscover");
    case "web":
      return t("surfaceWeb");
    case "webMultimodal":
      return t("surfaceWebMultimodal");
  }
}

function dayLabel(format: ReturnType<typeof useFormatter>, key: string) {
  return format.dateTime(new Date(`${key}T12:00:00.000Z`), {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

export function AiSearchWorkspace(props: AiSearchWorkspaceProps) {
  const t = useTranslations("projectSearchInsights.aiSearch");
  const format = useFormatter();
  const router = useRouter();
  const historyStart = dayLabel(format, GSC_GEN_AI_HISTORY_START);

  if (!props.property || !props.overview) {
    return (
      <Card size="md">
        <EmptyState
          compact
          action={
            <Button href={props.performanceHref} size="sm" variant="secondary">
              {t("noPropertyAction")}
            </Button>
          }
          description={t("noPropertyDescription")}
          title={t("noPropertyTitle")}
        />
      </Card>
    );
  }
  const overview = props.overview;
  const isWeb = props.surface === "web";
  const share = overview.status === "ready" && isWeb ? overview.shareOfWebClicks : null;
  const shareImpressions =
    overview.status === "ready" && isWeb ? overview.shareOfWebImpressions : null;
  return (
    <section aria-label={t("title")} className="flex flex-col gap-4" data-ai-search="">
      <SearchInsightsContextCard>
        {props.propertyPicker}
        <div className="min-w-0 max-w-full overflow-x-auto">
          <SegmentedControl
            ariaLabel={t("periodLabel")}
            fitContent
            onChange={(period) =>
              router.push(aiSearchHref(props.base, props.query, { period }), { scroll: false })
            }
            options={AI_SEARCH_PERIODS.map((days) => ({
              label: t("periodDays", { days }),
              value: `${days}` as const,
            }))}
            optionClassName="whitespace-nowrap"
            size="toolbar"
            value={`${props.days}`}
          />
        </div>
        {overview.status === "ready" ? (
          <span className="text-ui-caption text-fg-muted">
            {t("windowLabel", {
              end: dayLabel(format, overview.window.current.end),
              start: dayLabel(format, overview.window.current.start),
            })}
          </span>
        ) : null}
      </SearchInsightsContextCard>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-ui-section font-semibold text-fg">{t("title")}</h2>
          <p className="m-0 max-w-3xl text-ui-caption text-fg-muted">
            {t(isWeb ? "description" : "surfaceDescription")}
          </p>
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto">
          <SegmentedControl
            ariaLabel={t("surfaceLabel")}
            fitContent
            onChange={(surface) =>
              router.push(aiSearchHref(props.base, props.query, { surface }), { scroll: false })
            }
            options={SEARCH_INSIGHTS_AI_SEARCH_TYPES.map((surface) => ({
              label: surfaceLabel(t, surface),
              value: surface,
            }))}
            optionClassName="whitespace-nowrap"
            size="toolbar"
            value={props.surface}
          />
        </div>
      </header>
      {props.view === "archived" ? (
        <InlineCallout className="items-center" contentClassName="flex-1" tint="neutral">
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1">{t("archivedNote")}</span>
            {props.hasActiveProperty ? (
              <Button
                href={aiSearchHref(props.base, props.query, { activeProperty: true })}
                size="xs"
                variant="secondary"
              >
                {t("backToActive")}
              </Button>
            ) : null}
          </span>
        </InlineCallout>
      ) : null}
      {overview.status === "waiting" ? (
        <Card size="md">
          <EmptyState
            compact
            description={
              isWeb
                ? t("waitingDescription", { date: historyStart })
                : t("chartFloor", { date: historyStart })
            }
            title={t("waitingTitle")}
          />
        </Card>
      ) : (
        <>
          {overview.window.current.start <= GSC_GEN_AI_HISTORY_START ? (
            <InlineCallout tint="yellow">{t("chartFloor", { date: historyStart })}</InlineCallout>
          ) : null}
          <AiSearchKpiRow
            previous={overview.previousTotals}
            share={share}
            shareImpressions={shareImpressions}
            totals={overview.totals}
          />
          <p className="m-0 text-ui-caption text-fg-muted">
            {share === null && shareImpressions === null ? t("shareUnavailable") : t("subsetNote")}
          </p>
          <AiSearchChart
            points={overview.perDay}
            context={t("propertyLabel", { property: props.property.label })}
            projectId={props.projectId}
          />
          <AiSearchBreakdownCard
            key={`${props.projectId}:${props.property.value}:${props.days}:${props.surface}`}
            days={props.days}
            liveAvailable={props.view === "active"}
            loadAction={props.loadAction}
            pageLimit={props.pageLimit}
            pages={overview.pages}
            pagesReady={overview.pagesReady}
            projectId={props.projectId}
            property={props.property.value}
            searchType={props.surface}
          />
        </>
      )}
    </section>
  );
}
