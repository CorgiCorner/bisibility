"use client";

import { OrganicCompetitorDiscoveryCard } from "@/components/competitors/OrganicCompetitorDiscoveryCard";
import { SerpDetectedCompetitorsCard } from "@/components/competitors/SerpDetectedCompetitorsCard";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type {
  DiscoverOrganicCompetitorsAction,
  ReadCachedOrganicCompetitorsAction,
} from "@/lib/actions/competitors";
import type { CompetitorDiscoveryEvidenceItem } from "@/lib/competitors/types";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import type { CompetitorDiscoveryContext } from "@/lib/queries/competitor-discovery";
import type { ProjectRef } from "@/lib/routing/app-path";
import { useTranslations } from "next-intl";
import { useState } from "react";

type DiscoverySourceMode = "serp" | "organic";

type CompetitorsDiscoverTabProps = {
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  canCreate: boolean;
  canUpdate: boolean;
  confirmSuggestedAction?: (input: unknown) => Promise<unknown>;
  discoverAction?: DiscoverOrganicCompetitorsAction;
  discoveryContext?: CompetitorDiscoveryContext;
  dismissSuggestionAction?: (input: unknown) => Promise<unknown>;
  initialDiscovered?: {
    fetchedAt: string;
    languageCode?: string;
    locationCode?: number;
    rows: OrganicCompetitorRow[];
  } | null;
  locationId?: string;
  projectDomain?: string;
  projectId: string;
  projectRef: ProjectRef;
  readCachedAction?: ReadCachedOrganicCompetitorsAction;
  suggestionEvidence: readonly CompetitorDiscoveryEvidenceItem[];
  targetKeywordsCount?: number;
  trackedDomains: readonly string[];
};

export function CompetitorsDiscoverTab({
  addCompetitorAction,
  canCreate,
  canUpdate,
  confirmSuggestedAction,
  discoverAction,
  discoveryContext,
  dismissSuggestionAction,
  initialDiscovered,
  locationId,
  projectDomain,
  projectId,
  projectRef,
  readCachedAction,
  suggestionEvidence,
  targetKeywordsCount,
  trackedDomains,
}: Readonly<CompetitorsDiscoverTabProps>) {
  const t = useTranslations("projectCompetitors.discovery");
  const wsT = useTranslations("projectCompetitors.workspace");

  const [source, setSource] = useState<DiscoverySourceMode>(() =>
    suggestionEvidence.length > 0 || !discoverAction ? "serp" : "organic",
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-bg-elev px-4 py-3">
        <div className="min-w-0">
          <h2 className="m-0 text-[14px] font-semibold text-fg">{wsT("discoverIntroTitle")}</h2>
          <p className="m-0 mt-0.5 text-[12px] text-fg-muted">{wsT("discoverIntroDescription")}</p>
        </div>
        {discoverAction ? (
          <SegmentedControl
            ariaLabel={t("tabsAria")}
            fitContent
            onChange={(value) => setSource(value)}
            options={[
              { label: `${t("serpTab")} · ${t("serpTabFree")}`, value: "serp" as const },
              { label: `${t("organicTab")} · ${t("organicTabPaid")}`, value: "organic" as const },
            ]}
            size="toolbar"
            value={source}
          />
        ) : null}
      </div>

      {source === "serp" ? (
        <SerpDetectedCompetitorsCard
          canCreate={canCreate}
          canUpdate={canUpdate}
          confirmAction={confirmSuggestedAction}
          dismissAction={dismissSuggestionAction}
          evidence={suggestionEvidence}
          onSwitchToOrganic={discoverAction ? () => setSource("organic") : undefined}
          projectId={projectId}
          projectRef={projectRef}
        />
      ) : (
        <OrganicCompetitorDiscoveryCard
          addCompetitorAction={addCompetitorAction}
          canCreate={canCreate}
          discoverAction={discoverAction}
          discoveryContext={discoveryContext}
          initialFetchedAt={initialDiscovered?.fetchedAt ?? null}
          initialRows={initialDiscovered?.rows ?? null}
          languageCode={initialDiscovered?.languageCode}
          locationCode={initialDiscovered?.locationCode}
          locationId={locationId}
          projectDomain={projectDomain}
          projectId={projectId}
          projectRef={projectRef}
          readCachedAction={readCachedAction}
          targetKeywordsCount={targetKeywordsCount}
          trackedDomains={trackedDomains}
        />
      )}
    </div>
  );
}
