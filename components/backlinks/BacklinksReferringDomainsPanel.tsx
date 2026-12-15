"use client";

import { ActionPaymentModal } from "@/components/action-payment/ActionPaymentModal";
import { ActionPaymentPrice } from "@/components/action-payment/ActionPaymentPrice";
import { PaymentChargeLine } from "@/components/action-payment/PaymentChargeLine";
import { unresolvedPayment } from "@/components/action-payment/unresolved-payment";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import type { ActionPaymentReceipt } from "@/lib/action-payment/contract";
import type { LoadReferringDomainsAction } from "@/lib/actions/backlinks";
import { REFERRING_DOMAINS_MAX_OFFSET, type ReferringDomainsPageData } from "@/lib/backlinks/types";
import type { BacklinkTargetScope, ReferringDomainRow } from "@/lib/providers/types";
import { ArrowClockwiseIcon as RefreshIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { MagnifyingGlassIcon as SearchIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  compareReferringDomains,
  type ReferringDomainSortKey,
} from "./backlinks-referring-domains-model";
import { ReferringDomainsTable } from "./ReferringDomainsTable";

export type BacklinksReferringDomainsPanelProps = {
  fallback?: ReactNode;
  includeSubdomains: boolean;
  initialData?: ReferringDomainsPageData | null;
  loadReferringDomainsAction?: LoadReferringDomainsAction;
  onLoaded?: (data: ReferringDomainsPageData) => void;
  onSpend?: (costCents: number) => void;
  onVisibleRowsChange?: (rows: ReferringDomainRow[] | null) => void;
  paymentOptionId?: string;
  projectId: string;
  provider?: string;
  readOnly?: boolean;
  snapshotRef?: string;
  target: string;
  targetScope: BacklinkTargetScope;
  totalDomains: number;
};

export function BacklinksReferringDomainsPanel({
  fallback,
  includeSubdomains,
  initialData = null,
  loadReferringDomainsAction,
  onLoaded,
  onSpend,
  onVisibleRowsChange,
  paymentOptionId,
  projectId,
  provider,
  readOnly = false,
  snapshotRef,
  target,
  targetScope,
  totalDomains,
}: Readonly<BacklinksReferringDomainsPanelProps>) {
  const t = useTranslations("projectBacklinks.workspace.referringDomainsPanel");
  const paymentReview = useActionPaymentReview();
  const [data, setData] = useState<ReferringDomainsPageData | null>(initialData);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<ReferringDomainSortKey>("rank");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [receipt, setReceipt] = useState<ActionPaymentReceipt>();

  const scopeKey = `${snapshotRef ?? ""}:${target}`;
  const [prevReset, setPrevReset] = useState({ initialData, scopeKey });
  if (prevReset.scopeKey !== scopeKey || prevReset.initialData !== initialData) {
    const scopeChanged = prevReset.scopeKey !== scopeKey;
    const resetToEmpty = !initialData && prevReset.initialData !== null;
    setPrevReset({ initialData, scopeKey });
    if (scopeChanged || resetToEmpty || initialData) {
      setData(initialData);
    }
    if (scopeChanged || resetToEmpty) {
      setError(false);
      setUnresolved(false);
      setReceipt(undefined);
    }
  }

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    const visible = needle
      ? data.rows.filter((row) => row.domain.toLowerCase().includes(needle))
      : data.rows;
    return [...visible].sort((a, b) => compareReferringDomains(a, b, sortKey, sortDir));
  }, [data, query, sortDir, sortKey]);

  const onVisibleRowsChangeRef = useRef(onVisibleRowsChange);
  onVisibleRowsChangeRef.current = onVisibleRowsChange;
  useEffect(() => {
    onVisibleRowsChangeRef.current?.(data ? filtered : null);
  }, [data, filtered]);

  async function runLoad(offset: number, forceRefresh = false) {
    if (!loadReferringDomainsAction || loading || readOnly || unresolved) return;
    setLoading(true);
    setError(false);
    try {
      const outcome = await paymentReview.request(
        loadReferringDomainsAction,
        {
          forceRefresh,
          includeSubdomains,
          limit: 100,
          offset,
          paymentOptionId,
          projectId,
          provider,
          snapshotRef,
          target,
          targetScope,
        },
        target,
        (value, option) => ({ ...value, paymentOptionId: option.id, provider: option.providerId }),
      );
      if (!outcome) return;
      if ("payment" in outcome && outcome.payment && !("estimate" in outcome)) {
        setReceipt(outcome.payment);
      }
      if (unresolvedPayment(outcome)) setUnresolved(true);
      if (!outcome.ok || "estimate" in outcome) {
        if (outcome.ok === false && outcome.reason !== "payment_quote_required") setError(true);
        return;
      }
      if (outcome.costCents > 0) onSpend?.(outcome.costCents);
      const next: ReferringDomainsPageData = {
        fetchedAt: outcome.fetchedAt,
        fetchedCount: outcome.fetchedCount,
        hasMore: outcome.hasMore,
        nextOffset: outcome.nextOffset,
        rows: outcome.rows,
        totalCount: outcome.totalCount,
      };
      setData(next);
      onLoaded?.(next);
    } catch {
      setUnresolved(true);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  function toggleSort(key: ReferringDomainSortKey) {
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setSortDir(key === "domain" ? "asc" : "desc");
    }
  }

  const priceInput = (offset: number, forceRefresh = false) => ({
    forceRefresh,
    includeSubdomains,
    limit: 100,
    offset,
    paymentOptionId,
    projectId,
    provider,
    snapshotRef,
    target,
    targetScope,
  });

  const canLoad = Boolean(loadReferringDomainsAction && !readOnly);
  const nextOffset = data?.nextOffset ?? data?.rows.length ?? 0;
  const hasMore = Boolean(
    data &&
      (data.hasMore ?? data.rows.length < data.totalCount) &&
      nextOffset <= REFERRING_DOMAINS_MAX_OFFSET &&
      canLoad,
  );

  if (!data) {
    return (
      <div className="min-w-0">
        {canLoad && loadReferringDomainsAction ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-bg-subtle/60 px-4 py-2.5 text-[12.5px]">
            <span className="text-fg-muted">{t("promptDescription", { count: totalDomains })}</span>
            <div className="flex flex-wrap items-center gap-2">
              {error ? (
                <span className="text-[12px] text-red-text" role="status">
                  {t("loadFailed")}
                </span>
              ) : null}
              <button
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-border-control bg-bg-elev px-2.5 py-1 text-[12px] font-medium text-fg hover:bg-bg-subtle disabled:cursor-wait disabled:opacity-60"
                disabled={loading || unresolved}
                onClick={() => void runLoad(0)}
                type="button"
              >
                {loading ? t("loading") : t("loadButton")}{" "}
                <ActionPaymentPrice action={loadReferringDomainsAction} input={priceInput(0)} />
              </button>
            </div>
          </div>
        ) : null}
        {fallback}
        <ActionPaymentModal review={paymentReview} />
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-bg-subtle/50 px-4 py-2.5">
        <span className="text-[12.5px] font-medium text-fg">
          {t("loadedSummary", {
            loaded: filtered.length,
            total: Math.max(data.totalCount, totalDomains),
          })}
        </span>
        {receipt ? <PaymentChargeLine payment={receipt} /> : null}
        {error ? (
          <span className="text-[12px] text-red-text" role="status">
            {t("loadFailed")}
          </span>
        ) : null}
        <label className="relative ml-auto flex items-center">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute left-2.5 text-fg-muted"
            size={13}
            weight="regular"
          />
          <input
            aria-label={t("searchAria")}
            className="h-7 rounded-control border border-border-control bg-bg-elev pl-7 pr-2.5 text-[12px] text-fg placeholder:text-fg-muted focus:border-accent-solid focus:outline-none"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchPlaceholder")}
            type="search"
            value={query}
          />
        </label>
        {canLoad && loadReferringDomainsAction ? (
          <button
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-control border border-border-control bg-bg-elev px-2.5 text-[12px] font-medium text-fg hover:bg-bg-subtle disabled:cursor-wait disabled:opacity-60"
            disabled={loading || unresolved}
            onClick={() => void runLoad(0, true)}
            type="button"
          >
            <RefreshIcon aria-hidden size={12} weight="regular" />
            {t("refresh")}{" "}
            <ActionPaymentPrice action={loadReferringDomainsAction} input={priceInput(0, true)} />
          </button>
        ) : null}
      </div>
      {filtered.length > 0 ? (
        <ReferringDomainsTable
          onToggleSort={toggleSort}
          rows={filtered}
          sortDir={sortDir}
          sortKey={sortKey}
        />
      ) : (
        <p className="m-0 px-4 py-6 text-center text-[12.5px] text-fg-muted">
          {t("loadedSummary", { loaded: 0, total: Math.max(data.totalCount, totalDomains) })}
        </p>
      )}
      {hasMore && loadReferringDomainsAction ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-[12.5px]">
          <span />
          <button
            className="cursor-pointer border-0 bg-transparent p-0 text-[12.5px] font-medium text-accent-text hover:underline disabled:cursor-wait disabled:opacity-60"
            disabled={loading || unresolved}
            onClick={() => void runLoad(nextOffset)}
            type="button"
          >
            {loading ? t("loadingNext") : t("loadNext")}{" "}
            <ActionPaymentPrice
              action={loadReferringDomainsAction}
              input={priceInput(nextOffset)}
            />
          </button>
        </div>
      ) : null}
      <ActionPaymentModal review={paymentReview} />
    </div>
  );
}
