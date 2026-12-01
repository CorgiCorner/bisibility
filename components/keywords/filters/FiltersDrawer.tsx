"use client";

import { ReplaySurface } from "@/components/analytics/ReplaySurface";
import { KeywordsScopeLocationSelect } from "@/components/keywords/KeywordsScopeControls";
import { useMarketContext } from "@/components/markets/MarketContextProvider";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import {
  type ChangeFilter,
  emptyKeywordFilters,
  getFilterChips,
  type KeywordFilters,
  type LastCheckFilter,
  type PositionBucketId,
} from "@/lib/keywords/keyword-filter-model";
import type { ActiveLens, LensLocationOption } from "@/lib/keywords/lens-model";
import type {
  RankTrackerListFacets,
  RankTrackerQueryState,
} from "@/lib/keywords/rank-tracker-query-types";
import type { KeywordRow } from "@/lib/queries/keywords";
import { ChartLineUpIcon as ChartLineUp } from "@phosphor-icons/react/dist/csr/ChartLineUp";
import { ImageIcon as Image } from "@phosphor-icons/react/dist/csr/Image";
import { LinkSimpleIcon as LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { ListBulletsIcon as ListBullets } from "@phosphor-icons/react/dist/csr/ListBullets";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { MapPinIcon as MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { PlayCircleIcon as PlayCircle } from "@phosphor-icons/react/dist/csr/PlayCircle";
import { QuestionIcon as Question } from "@phosphor-icons/react/dist/csr/Question";
import { QuotesIcon as Quotes } from "@phosphor-icons/react/dist/csr/Quotes";
import { SparkleIcon as Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { TagIcon as Tag } from "@phosphor-icons/react/dist/csr/Tag";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  FilterCheckTile,
  type FilterIcon,
  FilterSection,
  FilterSegment,
  FilterSelect,
  FilterSwitchRow,
  KeywordAttributeFilters,
  toggleFilterValue,
} from "./FilterDrawerControls";
import { FilterFacetPillSection } from "./FilterFacetPillSection";
import { getFilterFacets } from "./keyword-filter-facets";
import {
  localizedChangeOptions,
  localizedLastCheckOptions,
  localizedMeasurementResults,
  localizedPositionBuckets,
  localizedSchedules,
  localizedSerpFeatures,
} from "./keyword-filter-presentation";

type FiltersDrawerProps = {
  basePath: string;
  facets?: RankTrackerListFacets;
  filters: KeywordFilters;
  lens?: ActiveLens;
  locationOptions?: LensLocationOption[];
  onApply?: (filters: KeywordFilters, locationId?: string | null) => void;
  onChange: (filters: KeywordFilters) => void;
  onClose: () => void;
  open: boolean;
  rows: KeywordRow[];
  query?: RankTrackerQueryState;
  viewId?: string | null;
};

const serpIcons: Record<string, FilterIcon> = {
  ai: Sparkle,
  featured: Quotes,
  image: Image,
  paa: Question,
  sitelinks: ListBullets,
  video: PlayCircle,
};

export function FiltersDrawer({
  basePath,
  facets: serverFacets,
  filters,
  lens,
  locationOptions = [],
  onApply,
  onChange,
  onClose,
  open,
  rows,
  query,
  viewId = null,
}: Readonly<FiltersDrawerProps>) {
  const t = useTranslations("projectRankTracker.keywordImport.management.filters");
  const { market } = useMarketContext();
  const activeLocationId = lens?.locationId ?? null;
  const [draftLocationId, setDraftLocationId] = useState(activeLocationId);
  useEffect(() => {
    if (open) setDraftLocationId(activeLocationId);
  }, [open, activeLocationId]);
  const canChooseLocation = Boolean(lens && !market);
  const facets = serverFacets ?? getFilterFacets(rows);
  const positions = localizedPositionBuckets(t);
  const positionCounts = new Map(facets.positions.map((bucket) => [bucket.id, bucket.count]));
  const changes = localizedChangeOptions(t);
  const lastChecks = localizedLastCheckOptions(t);
  const serp = localizedSerpFeatures(t);
  const activeCount =
    getFilterChips(filters).length +
    Math.max(0, filters.position.length - 1) +
    Number(canChooseLocation && draftLocationId !== null);

  function patch(patchValue: Partial<KeywordFilters>) {
    onChange({ ...filters, ...patchValue });
  }

  return (
    <Sheet
      footer={
        <ReplaySurface kind="rank-tracker" className="flex items-center gap-2.5">
          <Button
            onClick={() => {
              onChange(emptyKeywordFilters);
              if (canChooseLocation) setDraftLocationId(null);
            }}
            type="button"
            variant="secondary"
          >
            {t("reset")}
          </Button>
          <Button
            onClick={() => {
              if (onApply) {
                if (canChooseLocation) onApply(filters, draftLocationId);
                else onApply(filters);
              } else onClose();
            }}
            style={{ flex: 1 }}
            type="button"
          >
            {t("showResults")}
          </Button>
        </ReplaySurface>
      }
      heightVariant="filters"
      onClose={onClose}
      open={open}
      title={
        <span className="inline-flex items-baseline gap-2">
          <span>{t("title")}</span>
          {activeCount > 0 ? (
            <span className="font-sans tabular-nums text-[11px] font-medium text-fg-muted">
              {t("active", { count: activeCount })}
            </span>
          ) : null}
        </span>
      }
      widthVariant="filters"
    >
      <ReplaySurface kind="rank-tracker" className="-mt-1">
        {lens && canChooseLocation ? (
          <FilterSection icon={MapPin} title={t("scope")}>
            <div className="mt-[13px]">
              <KeywordsScopeLocationSelect
                basePath={basePath}
                lens={{ ...lens, locationId: draftLocationId }}
                locationOptions={locationOptions}
                onLocationChange={onApply ? setDraftLocationId : undefined}
                triggerClassName="w-full justify-between bg-transparent"
                query={query}
                viewId={viewId}
              />
            </div>
          </FilterSection>
        ) : null}

        <FilterSection icon={ChartLineUp} title={t("rankingData")}>
          <div className="mb-2 mt-[11px] text-[12px] text-fg-muted">{t("currentPosition")}</div>
          <div className="grid grid-cols-2 gap-[7px]">
            {positions.map((bucket) => (
              <FilterCheckTile
                active={filters.position.includes(bucket.id)}
                count={positionCounts.get(bucket.id) ?? 0}
                key={bucket.id}
                label={bucket.label}
                onClick={() =>
                  patch({
                    position: toggleFilterValue(filters.position, bucket.id as PositionBucketId),
                  })
                }
              />
            ))}
          </div>
          <div className="mb-2 mt-4 text-[12px] text-fg-muted">{t("positionChange")}</div>
          <FilterSegment<ChangeFilter>
            ariaLabel={t("positionChangeAria")}
            onChange={(change) => patch({ change })}
            options={changes}
            value={filters.change}
          />
          <div className="mb-2 mt-4 text-[12px] text-fg-muted">{t("lastCheck")}</div>
          <FilterSegment<LastCheckFilter>
            ariaLabel={t("lastCheckAria")}
            onChange={(lastCheck) => patch({ lastCheck })}
            options={lastChecks}
            value={filters.lastCheck}
          />
          <div className="mt-4 flex flex-wrap items-start gap-x-5 gap-y-3">
            <FilterSelect
              label={t("measurementResult")}
              value={filters.measurementResult}
              options={localizedMeasurementResults(t)}
              onChange={(measurementResult) => patch({ measurementResult })}
            />
            <FilterSelect
              label={t("schedule")}
              value={filters.schedule}
              options={localizedSchedules(t)}
              onChange={(schedule) => patch({ schedule })}
            />
          </div>
        </FilterSection>

        <KeywordAttributeFilters filters={filters} onChange={patch} />

        <FilterSection icon={MagnifyingGlass} title={t("serpFeatures")}>
          <div className="mt-[13px] grid grid-cols-2 gap-[7px]">
            {serp.map((feature) => (
              <FilterCheckTile
                active={filters.serp.includes(feature.id)}
                icon={serpIcons[feature.id]}
                key={feature.id}
                label={feature.label}
                onClick={() => patch({ serp: toggleFilterValue(filters.serp, feature.id) })}
              />
            ))}
          </div>
          <div className="mt-4">
            <FilterSwitchRow
              active={filters.aiOverviewShown}
              description={t("aiOverviewShownDescription")}
              label={t("aiOverviewShown")}
              onChange={() => patch({ aiOverviewShown: !filters.aiOverviewShown })}
            />
          </div>
        </FilterSection>

        <FilterFacetPillSection
          facets={facets.tags}
          icon={Tag}
          onChange={(tags) => patch({ tags })}
          title={t("tags")}
          values={filters.tags}
        />
        <FilterFacetPillSection
          facets={facets.topics}
          icon={ListBullets}
          onChange={(topics) => patch({ topics })}
          title={t("topics")}
          values={filters.topics}
        />
        <FilterFacetPillSection
          facets={facets.intents}
          icon={Sparkle}
          onChange={(intents) => patch({ intents })}
          title={t("intent")}
          values={filters.intents}
        />

        <FilterSection icon={LinkSimple} title={t("urls")}>
          <div className="mt-[13px] grid gap-4">
            <FilterSwitchRow
              active={filters.wrongUrl}
              description={t("wrongUrlDescription")}
              label={t("wrongUrl")}
              onChange={() => patch({ wrongUrl: !filters.wrongUrl })}
            />
            <FilterSwitchRow
              active={filters.urlChanged}
              description={t("urlChangedDescription")}
              label={t("urlChanged")}
              onChange={() => patch({ urlChanged: !filters.urlChanged })}
            />
          </div>
        </FilterSection>
      </ReplaySurface>
    </Sheet>
  );
}
