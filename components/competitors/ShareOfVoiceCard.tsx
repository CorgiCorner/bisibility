"use client";

import { LocalizedMeasurementHelp } from "@/components/measurement-help/LocalizedMeasurementHelp";
import { Card } from "@/components/ui/Card";
import { type RowActionItem, RowActionsMenu } from "@/components/ui/RowActionsMenu";
import { SectionTitle } from "@/components/ui/SectionTitle";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import type { CompetitorFilter, CompetitorKind, CompetitorMarket } from "@/lib/competitors/types";
import { competitorWorkspaceHref } from "@/lib/competitors/workspace-navigation";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { InfoIcon as Info } from "@phosphor-icons/react/dist/csr/Info";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { CompetitorFilterControls } from "./CompetitorFilterControls";
import { CompetitorTile } from "./CompetitorTile";
import { SOV_LIST_CLASS, SOV_NAME_COL_CLASS, SOV_ROW_CLASS } from "./competitors-sov-layout";
import { ManagedCompetitorControls } from "./ManagedCompetitorControls";

type ShareOfVoiceCardProps = {
  activeViewId?: string | null;
  canDelete: boolean;
  canUpdate: boolean;
  filter: CompetitorFilter;
  market: CompetitorMarket;
  onFilterChange: (filter: CompetitorFilter) => void;
  projectId: string;
  projectRef?: ProjectRef;
  scope?: CompetitorScope | null;
  scopeControls?: ReactNode;
  showFilters?: boolean;
};

const kindStyles = {
  You: { color: "var(--accent-text)", background: "var(--accent-soft)" },
  Managed: {
    color: "var(--blue)",
    background: "color-mix(in srgb, var(--blue) 12%, transparent)",
  },
} satisfies Record<CompetitorKind, { color: string; background: string }>;

export function ShareOfVoiceCard({
  activeViewId = null,
  canDelete,
  canUpdate,
  filter,
  market,
  onFilterChange,
  projectId,
  projectRef,
  scope = null,
  scopeControls,
  showFilters = true,
}: Readonly<ShareOfVoiceCardProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const sovCol = useTranslations("projectCompetitors.ui.sovCol");
  const router = useRouter();
  const format = useFormatter();
  const emptyCopy = {
    quality_unknown: t("sovQualityUnknown"),
    completed_unranked: t("sovCompletedUnranked"),
    filter_excludes_all: t("sovFilterExcludesAll"),
    no_volume_data: t("sovNoVolume"),
    no_completed_checks: t("sovNoCompletedChecks"),
    ranked: null,
  }[market.dataState];

  return (
    <Card className="px-5 py-4.5" size="md">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            <SectionTitle>{t("shareOfVoice")}</SectionTitle>
            <LocalizedMeasurementHelp
              metricId={market.quality.metricId}
              definitionVersion={market.quality.definitionVersion}
              report={{ counts: market.quality }}
            />
          </div>
          <span className="text-xs text-fg-muted">
            {t("sovScope", {
              device: market.device === "mobile" ? t("mobile") : t("desktop"),
              language: market.languageLabel,
              location: market.location,
              partial: String(market.checkedKeywordCount < market.trackedKeywordCount),
              tracked: market.trackedKeywordCount,
            })}
          </span>
        </div>
        {showFilters ? (
          <CompetitorFilterControls
            filter={filter}
            onFilterChange={onFilterChange}
            tags={market.tags}
          />
        ) : null}
      </div>

      <p className="mt-3 text-xs text-fg-muted" aria-live="polite">
        {t("sovQuality", {
          measured: format.number(market.quality.measured),
          expected: format.number(market.quality.expected),
          unknown: format.number(market.quality.unknown),
          coverage:
            market.quality.dataCoverage === null
              ? t("sovCoverageUnknown")
              : format.number(market.quality.dataCoverage, {
                  style: "percent",
                  maximumFractionDigits: 0,
                }),
        })}
      </p>
      {scopeControls ? <div className="mt-3.5">{scopeControls}</div> : null}

      {emptyCopy ? (
        <div className="mt-4.5 rounded-control border border-dashed border-border bg-transparent px-3.5 py-3 text-[12.5px] leading-5 text-fg-muted">
          {emptyCopy}
        </div>
      ) : null}

      {market.dataState === "ranked" ? (
        <div className={SOV_LIST_CLASS}>
          {market.shares.map((competitor) => {
            const kind = kindStyles[competitor.kind];
            const sovValue = Math.max(0, Math.min(100, competitor.shareOfVoice ?? 0));
            const barWidth = sovValue > 0 ? `${Math.max(2, Math.round(sovValue))}%` : "0%";
            const managed =
              competitor.id && competitor.kind === "Managed"
                ? {
                    domain: competitor.domain,
                    id: competitor.id,
                    initials: competitor.initials,
                    label: competitor.label,
                  }
                : null;
            const actionItems: RowActionItem[] =
              managed && projectRef
                ? [
                    {
                      label: sovCol("compareRival"),
                      onSelect: () =>
                        router.push(
                          competitorWorkspaceHref(projectRef, {
                            rival: managed.id,
                            scope,
                            tab: "gap",
                            viewId: activeViewId,
                          }),
                        ),
                    },
                    {
                      label: t("inspectDomainOverview", { domain: competitor.domain }),
                      onSelect: () =>
                        router.push(
                          `${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(competitor.domain)}`,
                        ),
                    },
                    {
                      label: sovCol("inspectBacklinks", { domain: competitor.domain }),
                      onSelect: () =>
                        router.push(
                          `${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(competitor.domain)}&scope=site`,
                        ),
                    },
                    {
                      label: sovCol("manageTracked"),
                      onSelect: () =>
                        router.push(competitorWorkspaceHref(projectRef, { tab: "tracked" })),
                    },
                  ]
                : [];

            return (
              <div className={SOV_ROW_CLASS} key={competitor.id ?? competitor.domain}>
                <CompetitorTile domain={competitor.domain} initials={competitor.initials} />
                <span className={SOV_NAME_COL_CLASS}>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">
                      {competitor.label}
                    </span>
                    {competitor.kind === "Managed" ? (
                      <a
                        className="block truncate font-sans tabular-nums text-[10.5px] text-fg-muted outline-none transition-colors hover:text-accent-text focus-visible:text-accent-text"
                        href={`https://${competitor.domain}`}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {competitor.domain}
                      </a>
                    ) : competitor.label !== competitor.domain ? (
                      <span className="block truncate font-sans tabular-nums text-[10.5px] text-fg-muted">
                        {competitor.domain}
                      </span>
                    ) : null}
                  </span>
                  {competitor.kind === "You" ? (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 font-sans tabular-nums text-[9px] font-semibold uppercase"
                      style={{ backgroundColor: kind.background, color: kind.color }}
                    >
                      {t("you")}
                    </span>
                  ) : null}
                </span>
                <span className="h-2.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-bg-sunken">
                  <span
                    aria-hidden
                    className="block h-full rounded-full"
                    style={{ backgroundColor: competitor.color, width: barWidth }}
                  />
                </span>
                <span className="w-[104px] text-right font-sans tabular-nums text-xs font-semibold text-fg">
                  {t("sharedKeywordsPercent", {
                    count: competitor.sharedKeywords,
                    percent: Math.round(competitor.shareOfVoice ?? 0),
                  })}
                </span>
                <div className="hidden items-center gap-3 font-sans tabular-nums text-[11px] text-fg-muted xl:flex">
                  <span className="w-16 text-right">
                    {sovCol("avgPos")}{" "}
                    <strong className="font-semibold text-fg">
                      {competitor.avgPosition != null
                        ? `#${competitor.avgPosition.toFixed(1)}`
                        : "-"}
                    </strong>
                  </span>
                  <span className="w-14 text-right">
                    {sovCol("top3")}{" "}
                    <strong className="font-semibold text-fg">
                      {format.number(competitor.top3Count ?? 0)}
                    </strong>
                  </span>
                  <span className="w-16 text-right">
                    {sovCol("top10")}{" "}
                    <strong className="font-semibold text-fg">
                      {format.number(competitor.top10Count ?? 0)}
                    </strong>
                  </span>
                  {competitor.kind === "Managed" ? (
                    <span className="w-24 text-right">
                      {sovCol("aheadBehindValue", {
                        ahead: competitor.aheadOfYouCount ?? 0,
                        behind: competitor.behindYouCount ?? 0,
                      })}
                    </span>
                  ) : (
                    <span aria-hidden className="w-24" />
                  )}
                </div>
                {managed ? (
                  <div className="flex items-center gap-1.5">
                    <ManagedCompetitorControls
                      canDelete={canDelete}
                      canUpdate={canUpdate}
                      competitor={managed}
                      projectId={projectId}
                    />
                    {actionItems.length > 0 ? (
                      <RowActionsMenu
                        ariaLabel={t("actionsFor", { domain: competitor.domain })}
                        items={actionItems}
                        size="xs"
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      <p className="m-0 mt-4 flex items-center gap-2 border-border border-t pt-3.5 text-[11.5px] text-fg-muted">
        <Info weight="regular" aria-hidden className="shrink-0 text-accent-text" size={14} />
        {t("sovDefinition")}
      </p>
    </Card>
  );
}
