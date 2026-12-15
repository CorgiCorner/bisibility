"use client";

import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { ActionPaymentPrice } from "@/components/action-payment/ActionPaymentPrice";
import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { ResearchScopePicker } from "@/components/domain-overview/ResearchScopePicker";
import { Button } from "@/components/ui/Button";
import {
  FloatingSelectionBar,
  FloatingSelectionBarSpacer,
} from "@/components/ui/FloatingSelectionBar";
import { filterChipStateClassName } from "@/components/ui/filter-chip-styles";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import type {
  DiscoverOrganicCompetitorsAction,
  ReadCachedOrganicCompetitorsAction,
} from "@/lib/actions/competitors";
import { formatDisplayDate } from "@/lib/dates/format";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import type { CompetitorDiscoveryContext } from "@/lib/queries/competitor-discovery";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { ArrowClockwiseIcon as RefreshIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { MagnifyingGlassIcon as SearchIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { OrganicCompetitorDiscoveryTable } from "./OrganicCompetitorDiscoveryTable";
import { useOrganicDiscovery } from "./useOrganicDiscovery";

export type OrganicCompetitorDiscoveryCardProps = {
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  canCreate: boolean;
  discoverAction?: DiscoverOrganicCompetitorsAction;
  discoveryContext?: CompetitorDiscoveryContext;
  initialFetchedAt?: string | null;
  initialRows?: OrganicCompetitorRow[] | null;
  languageCode?: string;
  limit?: number;
  locationCode?: number;
  locationId?: string;
  projectDomain?: string;
  projectId: string;
  projectRef?: ProjectRef;
  readCachedAction?: ReadCachedOrganicCompetitorsAction;
  targetKeywordsCount?: number;
  trackedDomains: readonly string[];
};

export function OrganicCompetitorDiscoveryCard({
  addCompetitorAction,
  canCreate,
  discoverAction,
  discoveryContext,
  initialFetchedAt = null,
  initialRows = null,
  languageCode,
  limit = 25,
  locationCode,
  locationId,
  projectDomain,
  projectId,
  projectRef,
  readCachedAction,
  targetKeywordsCount,
  trackedDomains,
}: Readonly<OrganicCompetitorDiscoveryCardProps>) {
  const t = useTranslations("projectCompetitors.discovery");
  const dateDisplay = useDateDisplay();
  const state = useOrganicDiscovery({
    addCompetitorAction,
    discoverAction,
    discoveryContext,
    initialFetchedAt,
    initialRows,
    languageCode,
    limit,
    locationCode,
    locationId,
    projectDomain,
    projectId,
    readCachedAction,
    targetKeywordsCount,
    trackedDomains,
  });

  if (!discoverAction || !projectDomain) return null;

  const providerMissing = discoveryContext ? !discoveryContext.providerAvailable : false;

  return (
    <section
      aria-label={t("title")}
      className="grid min-w-0 gap-3 rounded-card border border-border bg-bg-elev p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SearchIcon aria-hidden className="text-fg-muted" size={14} weight="regular" />
            <h3 className="m-0 text-[13.5px] font-semibold text-fg">{t("title")}</h3>
          </div>
          <p className="m-0 mt-0.5 text-[12px] text-fg-muted">
            {t("subtitle", { domain: projectDomain })}
            {state.fetchedAt
              ? ` · ${t("lastFetched", { date: formatDisplayDate(state.fetchedAt.slice(0, 10), dateDisplay) })}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {discoveryContext && discoveryContext.catalogScopes.length > 0 ? (
            <ResearchScopePicker
              ariaLabel={t("marketScopeAria")}
              catalogScopes={discoveryContext.catalogScopes}
              onChange={(scope) => void state.handleScopeChange(scope)}
              researchScope={state.pickedScope}
              size="toolbar"
              trackedScopes={discoveryContext.trackedScopes}
              triggerClassName="max-w-[210px]"
              triggerTitle={t("marketScopeAria")}
            />
          ) : null}
          {discoveryContext ? (
            <MenuSelect
              ariaLabel={t("resultLimitAria")}
              onChange={(value) => {
                void state.handleLimitChange(Number(value));
              }}
              options={[
                { label: "25", value: "25" },
                { label: "50", value: "50" },
                { label: "100", value: "100" },
              ]}
              size="toolbar"
              value={String(state.selectedLimit)}
            />
          ) : null}
          {state.receipt ? <PaymentChargeLine payment={state.receipt} /> : null}
          {state.error ? <span className="text-[12px] text-red-text">{t("error")}</span> : null}
          {!providerMissing ? (
            <Button
              disabled={state.loading || state.unresolved}
              loading={state.loading}
              onClick={() => void state.runDiscovery(Boolean(state.rows))}
              size="sm"
              startIcon={
                state.rows ? <RefreshIcon aria-hidden size={13} weight="regular" /> : undefined
              }
              type="button"
              variant={state.rows ? "secondary" : "primary"}
            >
              {state.rows ? t("refresh") : t("discoverButton")}{" "}
              <ActionPaymentPrice
                action={discoverAction}
                input={{ ...state.baseInput, forceRefresh: Boolean(state.rows) }}
              />
            </Button>
          ) : null}
        </div>
      </div>

      {providerMissing ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-dashed border-border px-3.5 py-3 text-xs text-fg-muted">
          <span>{t("providerUnavailable")}</span>
          {projectRef ? (
            <Link
              className="font-semibold text-accent-text hover:underline"
              href={appPath(projectRef, "providers")}
            >
              {t("configureProvider")}
            </Link>
          ) : null}
        </div>
      ) : null}

      {state.rows ? (
        state.rows.length === 0 ? (
          <p className="m-0 text-[12.5px] text-fg-muted">{t("empty")}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarSearch
                className="min-w-[180px]"
                id="organic-discovery-search"
                label={t("searchDomains")}
                onChange={state.setSearch}
                placeholder={t("searchDomains")}
                value={state.search}
              />
              <button
                aria-pressed={state.hideTracked}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${filterChipStateClassName(
                  state.hideTracked,
                )}`}
                onClick={() => state.setHideTracked((prev) => !prev)}
                type="button"
              >
                {t("hideTracked")}
              </button>
              <button
                aria-pressed={state.hidePlatforms}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${filterChipStateClassName(
                  state.hidePlatforms,
                )}`}
                onClick={() => state.setHidePlatforms((prev) => !prev)}
                type="button"
              >
                {t("hidePlatforms")}
              </button>
            </div>
            <OrganicCompetitorDiscoveryTable
              addingDomain={state.addingDomain}
              canAdd={canCreate && Boolean(addCompetitorAction)}
              onAdd={(domain) => void state.handleAdd(domain)}
              onToggleSelect={state.toggleSelect}
              onToggleSort={state.toggleSort}
              projectRef={projectRef ?? projectId}
              rows={state.sortedRows}
              selectedDomains={state.selectedDomains}
              sortDir={state.sortDir}
              sortKey={state.sortKey}
              trackedSet={state.trackedSet}
            />
          </>
        )
      ) : null}

      {state.selectedDomains.size > 0 ? <FloatingSelectionBarSpacer /> : null}
      <FloatingSelectionBar
        ariaLabel={t("selectionActionsAria")}
        clearLabel={t("clearSelection")}
        count={state.selectedDomains.size}
        countLabel={t("selectedCount", { count: state.selectedDomains.size })}
        onClear={state.clearSelection}
      >
        {canCreate && addCompetitorAction ? (
          <Button
            disabled={state.bulkBusy}
            onClick={() => void state.handleBulkAdd()}
            size="xs"
            type="button"
          >
            {t("trackSelected", { count: state.selectedDomains.size })}
          </Button>
        ) : null}
      </FloatingSelectionBar>

      <ActionPaymentModal review={state.paymentReview} />
    </section>
  );
}
