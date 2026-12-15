"use client";

import { CompetitorsKpiStrip } from "@/components/competitors/CompetitorsKpiStrip";
import { ShareOfVoiceCard } from "@/components/competitors/ShareOfVoiceCard";
import { TopOpportunitiesCard } from "@/components/competitors/TopOpportunitiesCard";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import type { CompetitorFilter, CompetitorMarket } from "@/lib/competitors/types";
import type { ProjectRef } from "@/lib/routing/app-path";

type CompetitorsOverviewTabProps = {
  activeFilter: CompetitorFilter;
  activeViewId: string | null;
  canDelete: boolean;
  canUpdate: boolean;
  market: CompetitorMarket;
  onFilterChange: (filter: CompetitorFilter) => void;
  projectId: string;
  projectRef: ProjectRef;
  scope: CompetitorScope | null;
};

export function CompetitorsOverviewTab({
  activeFilter,
  activeViewId,
  canDelete,
  canUpdate,
  market,
  onFilterChange,
  projectId,
  projectRef,
  scope,
}: Readonly<CompetitorsOverviewTabProps>) {
  return (
    <>
      <CompetitorsKpiStrip
        activeViewId={activeViewId}
        market={market}
        projectRef={projectRef}
        scope={scope}
      />
      <ShareOfVoiceCard
        activeViewId={activeViewId}
        canDelete={canDelete}
        canUpdate={canUpdate}
        filter={activeFilter}
        market={market}
        onFilterChange={onFilterChange}
        projectId={projectId}
        projectRef={projectRef}
        scope={scope}
        showFilters={false}
      />
      <TopOpportunitiesCard
        activeViewId={activeViewId}
        market={market}
        projectRef={projectRef}
        scope={scope}
      />
    </>
  );
}
