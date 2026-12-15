"use client";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  FloatingSelectionBar,
  FloatingSelectionBarSpacer,
} from "@/components/ui/FloatingSelectionBar";
import { filterChipStateClassName } from "@/components/ui/filter-chip-styles";
import { ModuleMark } from "@/components/ui/ModuleMark";
import { ToolbarSearch } from "@/components/ui/ToolbarSearch";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import { capacityActionClient } from "@/lib/capacity/action";
import type { CompetitorDiscoveryEvidenceItem } from "@/lib/competitors/types";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { UsersThreeIcon as UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { SerpDetectedRow } from "./SerpDetectedRow";

type SerpDetectedCompetitorsCardProps = {
  canCreate: boolean;
  canUpdate: boolean;
  confirmAction?: (input: unknown) => Promise<unknown>;
  dismissAction?: (input: unknown) => Promise<unknown>;
  evidence: readonly CompetitorDiscoveryEvidenceItem[];
  onSwitchToOrganic?: () => void;
  projectId: string;
  projectRef: ProjectRef;
};

export function SerpDetectedCompetitorsCard({
  canCreate,
  canUpdate,
  confirmAction,
  dismissAction,
  evidence,
  onSwitchToOrganic,
  projectId,
  projectRef,
}: Readonly<SerpDetectedCompetitorsCardProps>) {
  const t = useTranslations("projectCompetitors.discovery");
  const uiT = useTranslations("projectCompetitors.ui");
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [includePlatforms, setIncludePlatforms] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [handled, setHandled] = useState<Set<string>>(() => new Set());
  const [busyDomain, setBusyDomain] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState(false);

  const visibleItems = useMemo(
    () => evidence.filter((item) => !handled.has(item.domain)),
    [evidence, handled],
  );
  const platformCount = useMemo(
    () => visibleItems.filter((item) => item.kind === "platform").length,
    [visibleItems],
  );
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return visibleItems.filter((item) => {
      if (!includePlatforms && item.kind === "platform") return false;
      if (needle && !item.domain.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [includePlatforms, search, visibleItems]);

  async function runSingle(mode: "track" | "dismiss", domain: string) {
    const fn =
      mode === "track" && confirmAction
        ? capacityActionClient(confirmAction as never)
        : mode === "dismiss"
          ? dismissAction
          : undefined;
    if (!fn || busyDomain || bulkBusy) return;
    setBusyDomain(domain);
    setError(false);
    try {
      await fn({ domain, projectId });
      setHandled((prev) => new Set([...prev, domain]));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(domain);
        return next;
      });
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusyDomain(null);
    }
  }

  async function runBulk(mode: "track" | "dismiss") {
    const fn =
      mode === "track" && confirmAction
        ? capacityActionClient(confirmAction as never)
        : mode === "dismiss"
          ? dismissAction
          : undefined;
    if (!fn || selected.size === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError(false);
    const done: string[] = [];
    for (const domain of selected) {
      try {
        await fn({ domain, projectId });
        done.push(domain);
      } catch {
        setError(true);
        break;
      }
    }
    if (done.length > 0) {
      setHandled((prev) => new Set([...prev, ...done]));
      setSelected((prev) => {
        const next = new Set(prev);
        for (const item of done) next.delete(item);
        return next;
      });
      router.refresh();
    }
    setBulkBusy(false);
  }

  if (visibleItems.length === 0) {
    return (
      <EmptyState
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              className="inline-flex min-h-9 items-center gap-2 rounded-control border border-border-control bg-bg-elev px-4 text-xs font-semibold text-fg hover:border-border-control-hover hover:text-accent-text"
              href={appPath(projectRef, "rank-tracker")}
            >
              {t("serpOpenRankTracker")}
            </Link>
            {onSwitchToOrganic ? (
              <Button onClick={onSwitchToOrganic} size="sm" type="button" variant="primary">
                {t("serpOpenOrganic")}
              </Button>
            ) : null}
          </div>
        }
        description={t("serpNoChecksDescription")}
        mark={<ModuleMark bordered icon={UsersThree} />}
        title={t("serpNoChecksTitle")}
      />
    );
  }

  return (
    <section
      aria-label={t("serpTitle")}
      className="grid min-w-0 gap-3 rounded-card border border-border bg-bg-elev p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-[13.5px] font-semibold text-fg">{t("serpTitle")}</h3>
            <span className="rounded-full bg-green-text/10 px-2 py-0.5 text-[10.5px] font-semibold text-green-text">
              {t("serpTabFree")}
            </span>
          </div>
          <p className="m-0 mt-0.5 text-[12px] text-fg-muted">{t("serpSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSearch
            className="min-w-[180px]"
            id="serp-discovery-search"
            label={t("searchDomains")}
            onChange={setSearch}
            placeholder={t("searchDomains")}
            value={search}
          />
          {platformCount > 0 ? (
            <button
              aria-pressed={includePlatforms}
              className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${filterChipStateClassName(
                includePlatforms,
              )}`}
              onClick={() => setIncludePlatforms((prev) => !prev)}
              type="button"
            >
              {t("includePlatforms", { count: platformCount })}
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <span className="text-xs text-red-text" role="status">
          {uiT("addError")}
        </span>
      ) : null}

      <div className="overflow-x-auto rounded-control border border-border">
        <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
          <thead>
            <tr
              className={cn(
                tableHeaderBorderClassName,
                "bg-bg-sunken text-[11px] uppercase text-fg-muted",
              )}
            >
              {canCreate && confirmAction ? <th className="w-10 px-3 py-2" /> : null}
              <th className="px-3 py-2 font-semibold">{t("columns.domain")}</th>
              <th className="px-3 py-2 font-semibold">{t("columns.coverage")}</th>
              <th className="px-3 py-2 text-right font-semibold">{t("columns.bestPosition")}</th>
              <th className="px-3 py-2 font-semibold">{t("columns.category")}</th>
              <th className="px-3 py-2 text-right font-semibold">{t("columns.action")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <SerpDetectedRow
                bulkBusy={bulkBusy}
                busyDomain={busyDomain}
                canCreate={canCreate}
                canUpdate={canUpdate}
                checked={selected.has(item.domain)}
                hasConfirm={Boolean(confirmAction)}
                hasDismiss={Boolean(dismissAction)}
                item={item}
                key={item.domain}
                onDismiss={(domain) => void runSingle("dismiss", domain)}
                onToggleSelect={(domain, checked) => {
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (checked) next.add(domain);
                    else next.delete(domain);
                    return next;
                  });
                }}
                onTrack={(domain) => void runSingle("track", domain)}
                projectRef={projectRef}
              />
            ))}
          </tbody>
        </table>
      </div>

      {selected.size > 0 ? <FloatingSelectionBarSpacer /> : null}
      <FloatingSelectionBar
        ariaLabel={t("selectionActionsAria")}
        clearLabel={t("clearSelection")}
        count={selected.size}
        countLabel={t("selectedCount", { count: selected.size })}
        onClear={() => setSelected(new Set())}
      >
        {canCreate && confirmAction ? (
          <Button disabled={bulkBusy} onClick={() => void runBulk("track")} size="xs" type="button">
            {t("trackSelected", { count: selected.size })}
          </Button>
        ) : null}
        {canUpdate && dismissAction ? (
          <Button
            disabled={bulkBusy}
            onClick={() => void runBulk("dismiss")}
            size="xs"
            type="button"
            variant="secondary"
          >
            {t("dismissSelected", { count: selected.size })}
          </Button>
        ) : null}
      </FloatingSelectionBar>
    </section>
  );
}
