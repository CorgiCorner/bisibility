"use client";

import { unresolvedPayment } from "@/components/action-payment/unresolved-payment";
import { useActionPaymentReview } from "@/components/action-payment/useActionPaymentReview";
import type { ActionPaymentReceipt } from "@/lib/action-payment/contract";
import type {
  DiscoverOrganicCompetitorsAction,
  ReadCachedOrganicCompetitorsAction,
} from "@/lib/actions/competitors";
import { capacityActionClient } from "@/lib/capacity/action";
import type { OrganicCompetitorRow } from "@/lib/providers/types";
import type { CompetitorDiscoveryContext } from "@/lib/queries/competitor-discovery";
import type { ResearchScope } from "@/lib/research/scope";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  type DiscoverySortKey,
  filterAndSortDiscoveryRows,
  intersectSelectedDiscoveryDomains,
  normalizeDiscoveryHost,
  toggleDiscoverySelectionSet,
  untrackedSelectedDiscoveryCandidates,
} from "./OrganicCompetitorDiscoveryTable";

export function useOrganicDiscovery({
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
}: {
  addCompetitorAction?: (input: unknown) => Promise<unknown>;
  discoverAction?: DiscoverOrganicCompetitorsAction;
  discoveryContext?: CompetitorDiscoveryContext;
  initialFetchedAt: string | null;
  initialRows: OrganicCompetitorRow[] | null;
  languageCode?: string;
  limit: number;
  locationCode?: number;
  locationId?: string;
  projectDomain?: string;
  projectId: string;
  readCachedAction?: ReadCachedOrganicCompetitorsAction;
  targetKeywordsCount?: number;
  trackedDomains: readonly string[];
}) {
  const router = useRouter();
  const paymentReview = useActionPaymentReview();

  const [pickedScope, setPickedScope] = useState<ResearchScope | null>(
    () => discoveryContext?.defaultScope ?? null,
  );
  const [selectedLimit, setSelectedLimit] = useState(limit);
  const [rows, setRows] = useState<OrganicCompetitorRow[] | null>(initialRows);
  const [fetchedAt, setFetchedAt] = useState<string | null>(initialFetchedAt);
  const [sortKey, setSortKey] = useState<DiscoverySortKey>("intersections");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const [hideTracked, setHideTracked] = useState(false);
  const [hidePlatforms, setHidePlatforms] = useState(false);
  const [selectedDomains, setSelectedDomains] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [unresolved, setUnresolved] = useState(false);
  const [receipt, setReceipt] = useState<ActionPaymentReceipt>();
  const [addedDomains, setAddedDomains] = useState<Set<string>>(() => new Set());
  const [addingDomain, setAddingDomain] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const activeLocationCode = pickedScope?.providerLocationCode ?? locationCode;
  const activeLanguageCode = pickedScope?.languageCode ?? languageCode;
  const activeLocationId = pickedScope ? undefined : locationId;
  const initialLocationCode = discoveryContext?.defaultScope?.providerLocationCode ?? locationCode;
  const initialLanguageCode = discoveryContext?.defaultScope?.languageCode ?? languageCode;
  const initialLocationId = discoveryContext?.defaultScope ? undefined : locationId;
  const initialScopeKey = `${initialLocationCode ?? ""}:${initialLanguageCode ?? ""}:${initialLocationId ?? ""}:${limit}:${projectDomain ?? ""}`;
  const requestSeqRef = useRef(0);

  const scopeKey = `${activeLocationCode ?? ""}:${activeLanguageCode ?? ""}:${activeLocationId ?? ""}:${selectedLimit}:${projectDomain ?? ""}`;
  const hasInitialRows = Boolean(initialRows);
  const [prevReset, setPrevReset] = useState({ hasInitialRows, initialFetchedAt, scopeKey });
  if (
    prevReset.hasInitialRows !== hasInitialRows ||
    prevReset.initialFetchedAt !== initialFetchedAt ||
    prevReset.scopeKey !== scopeKey
  ) {
    setPrevReset({ hasInitialRows, initialFetchedAt, scopeKey });
    const matchesInitial = scopeKey === initialScopeKey;
    setRows(matchesInitial ? initialRows : null);
    setFetchedAt(matchesInitial ? initialFetchedAt : null);
    setError(false);
    setUnresolved(false);
    setReceipt(undefined);
    setSelectedDomains(new Set());
  }

  const trackedSet = useMemo(() => {
    const next = new Set(trackedDomains.map(normalizeDiscoveryHost));
    for (const domain of addedDomains) next.add(normalizeDiscoveryHost(domain));
    return next;
  }, [addedDomains, trackedDomains]);

  const sortedRows = useMemo(
    () =>
      filterAndSortDiscoveryRows(rows, {
        hidePlatforms,
        hideTracked,
        search,
        sortDir,
        sortKey,
        trackedSet,
      }),
    [hidePlatforms, hideTracked, rows, search, sortDir, sortKey, trackedSet],
  );

  const baseInput = {
    languageCode: activeLanguageCode,
    limit: selectedLimit,
    locationCode: activeLocationCode,
    locationId: activeLocationId,
    projectId,
    target: projectDomain,
    targetKeywordsCount,
  };

  async function readCacheFor(options: {
    languageCode?: string;
    limit: number;
    locationCode?: number;
    locationId?: string;
  }) {
    const seq = ++requestSeqRef.current;
    setLoading(false);
    setRows(null);
    setFetchedAt(null);
    setReceipt(undefined);
    setError(false);
    setUnresolved(false);
    setSelectedDomains(new Set());
    if (!readCachedAction || !projectDomain || (!options.locationCode && !options.locationId)) {
      return;
    }
    try {
      const cached = await readCachedAction({
        languageCode: options.languageCode,
        limit: options.limit,
        locationCode: options.locationCode,
        locationId: options.locationId,
        projectId,
        target: projectDomain,
        targetKeywordsCount,
      });
      if (seq !== requestSeqRef.current) return;
      if (cached) {
        setRows(cached.rows);
        setFetchedAt(cached.fetchedAt);
      }
    } catch {
      /* Cache read failure leaves quote state cleanly intact. */
    }
  }

  async function handleScopeChange(nextScope: ResearchScope) {
    setPickedScope(nextScope);
    await readCacheFor({
      languageCode: nextScope.languageCode,
      limit: selectedLimit,
      locationCode: nextScope.providerLocationCode ?? undefined,
    });
  }

  async function handleLimitChange(nextLimit: number) {
    setSelectedLimit(nextLimit);
    await readCacheFor({
      languageCode: activeLanguageCode,
      limit: nextLimit,
      locationCode: activeLocationCode,
      locationId: activeLocationId,
    });
  }

  async function runDiscovery(forceRefresh = false) {
    if (loading || unresolved || !discoverAction || !projectDomain) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(false);
    try {
      const outcome = await paymentReview.request(
        discoverAction,
        { ...baseInput, forceRefresh },
        projectDomain,
        (value, option) => ({ ...value, paymentOptionId: option.id }),
      );
      if (seq !== requestSeqRef.current || !outcome) return;
      if ("payment" in outcome && outcome.payment && !("estimate" in outcome)) {
        setReceipt(outcome.payment);
      }
      if (unresolvedPayment(outcome)) setUnresolved(true);
      if (!outcome.ok || "estimate" in outcome) {
        if (outcome.ok === false && outcome.reason !== "payment_quote_required") setError(true);
        return;
      }
      setRows(outcome.rows);
      setFetchedAt(outcome.fetchedAt);
      setSelectedDomains((current) => intersectSelectedDiscoveryDomains(current, outcome.rows));
    } catch {
      if (seq === requestSeqRef.current) {
        setUnresolved(true);
        setError(true);
      }
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }

  async function handleAdd(domain: string) {
    if (!addCompetitorAction || addingDomain || bulkBusy) return;
    setAddingDomain(domain);
    try {
      const invoke = capacityActionClient(addCompetitorAction as never);
      await invoke({ domain, projectId });
      setAddedDomains((current) => new Set([...current, normalizeDiscoveryHost(domain)]));
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setAddingDomain(null);
    }
  }

  async function handleBulkAdd() {
    if (!addCompetitorAction || selectedDomains.size === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError(false);
    const invoke = capacityActionClient(addCompetitorAction as never);
    const candidates = untrackedSelectedDiscoveryCandidates(selectedDomains, rows, trackedSet);
    const added: string[] = [];
    for (const domain of candidates) {
      try {
        await invoke({ domain, projectId });
        added.push(normalizeDiscoveryHost(domain));
      } catch {
        setError(true);
        break;
      }
    }
    if (added.length > 0) {
      setAddedDomains((current) => new Set([...current, ...added]));
      setSelectedDomains(new Set());
      router.refresh();
    }
    setBulkBusy(false);
  }

  function toggleSort(key: DiscoverySortKey) {
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setSortDir(key === "domain" || key === "avgPosition" ? "asc" : "desc");
    }
  }

  function toggleSelect(domain: string, checked: boolean) {
    setSelectedDomains((prev) => toggleDiscoverySelectionSet(prev, domain, checked));
  }

  return {
    addingDomain,
    baseInput,
    bulkBusy,
    clearSelection: () => setSelectedDomains(new Set()),
    error,
    fetchedAt,
    handleAdd,
    handleBulkAdd,
    handleLimitChange,
    handleScopeChange,
    hidePlatforms,
    hideTracked,
    loading,
    paymentReview,
    pickedScope,
    receipt,
    rows,
    runDiscovery,
    search,
    selectedDomains,
    selectedLimit,
    setHidePlatforms,
    setHideTracked,
    setRows,
    setSearch,
    setSelectedLimit,
    sortDir,
    sortKey,
    sortedRows,
    toggleSelect,
    toggleSort,
    trackedSet,
    unresolved,
  };
}
