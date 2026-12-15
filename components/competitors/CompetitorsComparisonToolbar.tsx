"use client";

import { CompetitorFilterControls } from "@/components/competitors/CompetitorFilterControls";
import { CompetitorSavedViewsControl } from "@/components/competitors/CompetitorSavedViewsControl";
import { CompetitorScopeControls } from "@/components/competitors/CompetitorScopeControls";
import { Button } from "@/components/ui/Button";
import { downloadCompetitorMarketCsv } from "@/lib/competitors/competitor-csv";
import type { CompetitorSavedViewConfig } from "@/lib/competitors/saved-view-model";
import type {
  CompetitorFilter,
  CompetitorMarket,
  CompetitorsViewModel,
} from "@/lib/competitors/types";
import type { CompetitorWorkspaceTab } from "@/lib/competitors/workspace-navigation";
import type { DeleteSavedViewInput } from "@/lib/keywords/saved-view-model";
import type { ProjectMarketsView } from "@/lib/queries/project-markets";
import type { ProjectRef } from "@/lib/routing/app-path";
import type { KeywordPersonalViewContext } from "@/lib/saved-views/keyword-personal-context";
import type {
  CompetitorSavedView,
  CreateProjectSavedViewInput,
  SavedViewResource,
} from "@/lib/saved-views/model";
import { FunnelSimpleIcon as FunnelSimple } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { UploadSimpleIcon as UploadSimple } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useTranslations } from "next-intl";

type CompetitorsComparisonToolbarProps = {
  activeFilter: CompetitorFilter;
  activeTab: CompetitorWorkspaceTab;
  activeViewId: string | null;
  canCreateSharedView: boolean;
  config: CompetitorSavedViewConfig;
  createSavedViewAction?: (input: CreateProjectSavedViewInput) => Promise<SavedViewResource>;
  deletableSavedViewIds: readonly string[];
  deleteSavedViewAction?: (input: DeleteSavedViewInput) => Promise<unknown>;
  linkViewId?: string | null;
  market: CompetitorMarket;
  modified: boolean;
  onClearDraft: () => void;
  onDiscard: () => void;
  onFilterChange: (filter: CompetitorFilter) => void;
  onOpenScope: () => void;
  personalViews?: KeywordPersonalViewContext;
  projectId: string;
  projectMarkets?: ProjectMarketsView;
  projectRef: ProjectRef;
  savedViews: CompetitorSavedView[];
  view: CompetitorsViewModel;
};

export function CompetitorsComparisonToolbar({
  activeFilter,
  activeTab,
  activeViewId,
  canCreateSharedView,
  config,
  createSavedViewAction,
  deletableSavedViewIds,
  deleteSavedViewAction,
  linkViewId,
  market,
  modified,
  onClearDraft,
  onDiscard,
  onFilterChange,
  onOpenScope,
  personalViews,
  projectId,
  projectMarkets,
  projectRef,
  savedViews,
  view,
}: Readonly<CompetitorsComparisonToolbarProps>) {
  const t = useTranslations("projectCompetitors.workspace");

  return (
    <div className="flex flex-col gap-3">
      <CompetitorScopeControls
        markets={view.markets}
        projectRef={projectRef}
        projectMarkets={projectMarkets}
        scope={view.scope}
        tab={activeTab}
        viewId={linkViewId !== undefined ? linkViewId : activeViewId}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CompetitorFilterControls
          filter={activeFilter}
          onFilterChange={onFilterChange}
          tags={market.tags}
        />
        <div className="flex flex-wrap items-center gap-2">
          <CompetitorSavedViewsControl
            activeTab={activeTab}
            activeViewId={activeViewId}
            canCreateSharedView={canCreateSharedView}
            config={config}
            createSavedViewAction={createSavedViewAction}
            deletableSavedViewIds={deletableSavedViewIds}
            deleteSavedViewAction={deleteSavedViewAction}
            modified={modified}
            onClearDraft={onClearDraft}
            onDiscard={onDiscard}
            onSaved={onClearDraft}
            personalViews={personalViews}
            projectId={projectId}
            projectRef={projectRef}
            savedViews={savedViews}
          />
          <Button
            onClick={onOpenScope}
            size="sm"
            startIcon={<FunnelSimple weight="regular" aria-hidden size={13} />}
            variant="secondary"
          >
            {t("comparisonScope")}
          </Button>
          {activeTab !== "gap" ? (
            <Button
              onClick={() => downloadCompetitorMarketCsv(market)}
              size="sm"
              startIcon={<UploadSimple weight="regular" aria-hidden size={13} />}
              variant="secondary"
            >
              {t("export")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
