"use client";

import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import type { StoredResultFreshness } from "@/components/demo-research/StoredResultFreshness";
import { DomainModuleSwitcher } from "@/components/research/DomainModuleSwitcher";
import type { LoadReferringDomainsAction } from "@/lib/actions/backlinks";
import type { BacklinksSnapshot, ReferringDomainsPageData } from "@/lib/backlinks/types";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { BacklinksSnapshotMeta } from "./BacklinksSnapshotMeta";
import { BacklinksTable, type BacklinksTableProps } from "./BacklinksTable";
import { SummaryCards } from "./SummaryCards";

type BacklinksResultsProps = {
  estimateCents: number | null;
  refreshPrice?: ReactNode;
  loadMorePrice?: ReactNode;
  loadReferringDomainsAction?: LoadReferringDomainsAction;
  onLoadMore?: BacklinksTableProps["onLoadMore"];
  onReferringDomainsLoaded?: (data: ReferringDomainsPageData) => void;
  onRefresh?: () => void;
  onSpend?: (costCents: number) => void;
  addCompetitorAction?: (input: { domain: string; projectId: string }) => Promise<unknown>;
  canTrackCompetitor?: boolean;
  competitorDomains?: readonly string[];
  projectDomain?: string;
  projectId?: string;
  readOnly?: boolean;
  refreshing?: boolean;
  snapshot: Omit<BacklinksSnapshot, "cachedUntil"> & { cachedUntil?: string };
  storedFreshness?: StoredResultFreshness;
  tableProps?: Partial<
    Pick<
      BacklinksTableProps,
      | "initialAdvancedFilters"
      | "initialDrawerOpen"
      | "initialExpandedDomains"
      | "initialFilter"
      | "initialSlice"
      | "initialView"
      | "now"
      | "onViewChange"
    >
  >;
};

export function BacklinksResults(props: Readonly<BacklinksResultsProps>) {
  const t = useTranslations("projectBacklinks.workspace.snapshot");
  const [summaryOpen, setSummaryOpen] = useState(true);
  const hasSecondaryCharge = Boolean(
    (!props.readOnly &&
      props.snapshot.originalPayment &&
      props.snapshot.originalPayment.actionId !== props.snapshot.payment?.actionId) ||
      (props.readOnly && props.snapshot.appendPayment),
  );
  const hasPrimaryCharge = Boolean(
    props.readOnly
      ? (props.snapshot.originalPayment ?? props.snapshot.payment)
      : props.snapshot.payment,
  );

  return (
    <section aria-label={t("resultsAria")} className="grid min-w-0 gap-3">
      {props.projectId ? (
        <DomainModuleSwitcher
          active="backlinks"
          addCompetitorAction={props.addCompetitorAction}
          canTrackCompetitor={props.canTrackCompetitor}
          competitorDomains={props.competitorDomains}
          projectDomain={props.projectDomain}
          projectRef={props.projectId}
          target={props.snapshot.target}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <BacklinksSnapshotMeta {...props} />
        </div>
        <button
          aria-expanded={summaryOpen}
          className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-border-control bg-transparent px-2.5 py-1 text-[11.5px] font-medium text-fg-muted hover:text-fg focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-solid"
          onClick={() => setSummaryOpen((open) => !open)}
          type="button"
        >
          <CaretDown
            aria-hidden
            className={summaryOpen ? "rotate-180 transition-transform" : "transition-transform"}
            size={12}
            weight="regular"
          />
          {summaryOpen ? t("hideSummary") : t("showSummary")}
        </button>
      </div>
      {hasPrimaryCharge || hasSecondaryCharge ? (
        <details className="group rounded-control border border-border/80 bg-bg-elev/60 px-3 py-1.5 text-[12px] text-fg-muted">
          <summary className="cursor-pointer select-none list-none font-medium text-fg-muted hover:text-fg">
            <span className="inline-flex items-center gap-1.5">
              <CaretDown
                aria-hidden
                className="-rotate-90 transition-transform group-open:rotate-0"
                size={11}
                weight="regular"
              />
              {t("costDetails")}
            </span>
          </summary>
          <div className="mt-1.5 grid gap-1 border-t border-border/60 pt-1.5">
            {props.readOnly ? (
              <PaymentChargeLine
                original
                payment={props.snapshot.originalPayment ?? props.snapshot.payment}
              />
            ) : (
              <PaymentChargeLine payment={props.snapshot.payment} />
            )}
            {!props.readOnly &&
            props.snapshot.originalPayment &&
            props.snapshot.originalPayment.actionId !== props.snapshot.payment?.actionId ? (
              <PaymentChargeLine original payment={props.snapshot.originalPayment} />
            ) : null}
            {props.readOnly && props.snapshot.appendPayment ? (
              <PaymentChargeLine payment={props.snapshot.appendPayment} />
            ) : null}
          </div>
        </details>
      ) : null}
      {props.snapshot.historyUnavailable ? (
        <p role="status" className="text-sm text-fg-muted">
          {t("historyUnavailable")}
        </p>
      ) : null}
      {summaryOpen ? (
        <SummaryCards
          history={props.snapshot.history}
          historyUnavailable={props.snapshot.historyUnavailable}
          summary={props.snapshot.summary}
        />
      ) : null}
      <BacklinksTable
        fetchedRowCount={props.snapshot.fetchedRowCount}
        key={props.snapshot.fetchedAt}
        loadMorePrice={props.loadMorePrice}
        onLoadMore={props.readOnly ? undefined : props.onLoadMore}
        referringDomainsProps={
          props.projectId
            ? {
                includeSubdomains: props.snapshot.includeSubdomains,
                initialData: props.snapshot.referringDomains ?? null,
                loadReferringDomainsAction: props.loadReferringDomainsAction,
                onLoaded: props.onReferringDomainsLoaded,
                onSpend: props.onSpend,
                paymentOptionId:
                  props.snapshot.payment?.option.id ?? props.snapshot.originalPayment?.option.id,
                projectId: props.projectId,
                provider: props.snapshot.provider,
                readOnly: props.readOnly,
                snapshotRef: props.snapshot.snapshotRef,
                targetScope: props.snapshot.targetScope,
              }
            : undefined
        }
        rows={props.snapshot.rows}
        target={props.snapshot.target}
        totalDomains={props.snapshot.summary.referringDomainsTotal}
        totalRowsAvailable={props.snapshot.totalRowsAvailable}
        {...props.tableProps}
      />
    </section>
  );
}
