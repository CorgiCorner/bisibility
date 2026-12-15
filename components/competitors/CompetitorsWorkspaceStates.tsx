"use client";

import { CompetitorScopeControls } from "@/components/competitors/CompetitorScopeControls";
import type { KeywordWorkspaceActions } from "@/components/keywords/action-utils";
import { AddKeywordDrawer } from "@/components/keywords/add/AddKeywordDrawer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ModuleMark } from "@/components/ui/ModuleMark";
import type { CompetitorsViewModel } from "@/lib/competitors/types";
import {
  type CompetitorWorkspaceTab,
  competitorWorkspaceHref,
} from "@/lib/competitors/workspace-navigation";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { CaretRightIcon as CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { UsersThreeIcon as UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import Link from "next/link";
import { useTranslations } from "next-intl";

export function CompetitorsTabEmptyState({
  activeTab,
  activeViewId,
  addKeywordsAction,
  onTrackClose,
  onTrackOpen,
  projectMarkets,
  projectRef,
  requestedLocation,
  requestedScope,
  trackOpen,
  view,
}: Readonly<{
  activeTab: CompetitorWorkspaceTab;
  activeViewId: string | null;
  addKeywordsAction?: KeywordWorkspaceActions["addKeywordsAction"];
  onTrackClose: () => void;
  onTrackOpen: () => void;
  projectMarkets?: ProjectMarketsView;
  projectRef: ProjectRef;
  requestedLocation: CompetitorsViewModel["markets"][number] | null | undefined;
  requestedScope: CompetitorsViewModel["scope"];
  trackOpen: boolean;
  view: CompetitorsViewModel;
}>) {
  const t = useTranslations("projectCompetitors.workspace");
  if (view.managedCompetitors.length === 0) {
    return (
      <EmptyState
        action={
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-control border border-border-control bg-bg-elev px-4.5 text-[13.5px] font-semibold text-fg hover:border-border-control-hover hover:text-accent-text"
            href={competitorWorkspaceHref(projectRef, { tab: "discover" })}
          >
            {t("overviewEmptyCta")}
          </Link>
        }
        description={t("noCompetitorsDescription")}
        mark={<ModuleMark bordered icon={UsersThree} />}
        title={t("noCompetitorsTitle")}
      />
    );
  }
  if (view.markets.length === 0) {
    return (
      <CompetitorsNoKeywordsState
        competitorCount={view.managedCompetitors.length}
        competitorNames={view.managedCompetitors.map((item) => item.label).join(", ")}
        projectRef={projectRef}
      />
    );
  }
  return (
    <CompetitorsUntrackedMarketState
      activeTab={activeTab}
      activeViewId={activeViewId}
      addKeywordsAction={addKeywordsAction}
      onTrackClose={onTrackClose}
      onTrackOpen={onTrackOpen}
      projectId={view.projectId}
      projectMarkets={projectMarkets}
      projectRef={projectRef}
      requestedLocation={requestedLocation}
      requestedScope={requestedScope}
      trackOpen={trackOpen}
      view={view}
    />
  );
}

export function CompetitorsNoKeywordsState({
  competitorCount,
  competitorNames,
  projectRef,
}: Readonly<{
  competitorCount: number;
  competitorNames: string;
  projectRef: ProjectRef;
}>) {
  const t = useTranslations("projectCompetitors.workspace");
  return (
    <EmptyState
      action={
        <Link
          className="inline-flex min-h-10 items-center gap-2 rounded-control border border-border-control bg-bg-elev px-4.5 text-[13.5px] font-semibold text-fg hover:border-border-control-hover hover:text-accent-text"
          href={appPath(projectRef, "rank-tracker")}
        >
          {t("addKeywords")}
          <CaretRight aria-hidden size={14} weight="regular" />
        </Link>
      }
      description={t("noKeywordsDescription", {
        count: competitorCount,
        names: competitorNames,
      })}
      title={t("noKeywordsTitle")}
    />
  );
}

export function CompetitorsUntrackedMarketState({
  activeTab,
  activeViewId,
  addKeywordsAction,
  onTrackClose,
  onTrackOpen,
  projectId,
  projectMarkets,
  projectRef,
  requestedLocation,
  requestedScope,
  trackOpen,
  view,
}: Readonly<{
  activeTab?: CompetitorWorkspaceTab;
  activeViewId: string | null;
  addKeywordsAction?: KeywordWorkspaceActions["addKeywordsAction"];
  onTrackClose: () => void;
  onTrackOpen: () => void;
  projectId: string;
  projectMarkets?: ProjectMarketsView;
  projectRef: ProjectRef;
  requestedLocation: CompetitorsViewModel["markets"][number] | null | undefined;
  requestedScope: CompetitorsViewModel["scope"];
  trackOpen: boolean;
  view: CompetitorsViewModel;
}>) {
  const t = useTranslations("projectCompetitors.workspace");
  return (
    <div className="grid gap-5">
      <CompetitorScopeControls
        markets={view.markets}
        projectRef={projectRef}
        projectMarkets={projectMarkets}
        scope={view.scope}
        tab={activeTab}
        viewId={activeViewId}
      />
      <EmptyState
        action={
          requestedLocation && addKeywordsAction ? (
            <Button onClick={onTrackOpen}>{t("trackMarket")}</Button>
          ) : undefined
        }
        description={t("marketNotTrackedDescription")}
        title={t("marketNotTrackedTitle")}
      />
      {trackOpen && requestedLocation && requestedScope && addKeywordsAction ? (
        <AddKeywordDrawer
          addKeywordsAction={addKeywordsAction}
          defaultDevice={requestedScope.device}
          defaultLocation={requestedLocation.location}
          defaultLocationSelection={{
            canonicalKey: requestedLocation.canonicalKey,
            cityName: requestedLocation.cityName,
            countryCode: requestedLocation.countryCode,
            displayName: requestedLocation.location,
            hl: requestedLocation.hl,
            kind: requestedLocation.locationKind,
            languageLabel: requestedLocation.languageLabel,
            regionName: requestedLocation.regionName,
          }}
          onClose={onTrackClose}
          open
          projectId={projectId}
          projectMarkets={projectMarkets}
        />
      ) : null}
    </div>
  );
}
