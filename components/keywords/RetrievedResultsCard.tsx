"use client";

import { CountryLevelBadge } from "@/components/checks/runs/CheckRunDetails";
import { useDateDisplay } from "@/components/dates/DateFormatProvider";
import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import type {
  ObservationHistoryPage,
  RetainedHistorySnapshot,
} from "@/components/keyword-detail-history/history-contract";
import { validHistorySnapshot } from "@/components/keyword-detail-history/history-page-state";
import { RetainedSnapshotCard } from "@/components/keyword-detail-history/RetainedSnapshotCard";
import {
  SectionChevron,
  useSectionDisclosure,
} from "@/components/keyword-detail-history/section-disclosure";
import { Card } from "@/components/ui/Card";
import type { RetrievedResults, StoredResultsIndexEntry } from "@/lib/checks/contract";
import type { TrackedCompetitor } from "@/lib/competitors/serp-comparison";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/dates/format";
import { calendarDayKey } from "@/lib/keywords/position-history";
import type { KeywordRow } from "@/lib/queries/keywords";
import type {
  ExtendSnapshotAction,
  PreviewSnapshotExtensionAction,
} from "@/lib/serp/snapshot-extension";
import { classifyActionError, presentActionError } from "@/lib/ui/action-error";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CompetitorSnapshotCard } from "./CompetitorSnapshotCard";
import { RetrievedResultsCompare } from "./RetrievedResultsCompare";
import { RetrievedResultsHeader } from "./RetrievedResultsHeader";
import { RetrievedResultsOneCheck } from "./RetrievedResultsOneCheck";
import type { AddSerpCompetitorAction } from "./SerpRowCompetitorControl";
import { SnapshotDownloads } from "./SnapshotDownloads";
import { SnapshotExtensionControl } from "./SnapshotExtensionControl";
import { SnapshotExtensionResults } from "./SnapshotExtensionResults";

type LoadResults = (checkIds: string[]) => Promise<RetrievedResults[]>;
type CardProps = {
  addCompetitorAction?: AddSerpCompetitorAction;
  allTrackedCompetitorDomains?: readonly string[];
  canCreateCompetitor?: boolean;
  projectRef?: string;
  extendSnapshotAction?: ExtendSnapshotAction;
  previewSnapshotExtensionAction?: PreviewSnapshotExtensionAction;
  keyword?: Pick<KeywordRow, "location" | "device" | "engine"> & { keyword?: string };
  competitors?: readonly TrackedCompetitor[];
  ownDomain?: string;
  entries: readonly StoredResultsIndexEntry[];
  initialResults: RetrievedResults | null;
  loadResults: LoadResults;
  /** Legacy caller metadata cannot replace the selected check URL. */
  rankingUrl?: string | null;
  retentionDays: number | null;
  timeZone: string;
};

function LegacyRetrievedResultsCard({
  addCompetitorAction,
  allTrackedCompetitorDomains,
  canCreateCompetitor,
  projectRef,
  extendSnapshotAction,
  previewSnapshotExtensionAction,
  keyword,
  competitors = [],
  ownDomain = "",
  entries,
  initialResults,
  loadResults,
  retentionDays,
  timeZone,
}: Readonly<CardProps>) {
  const { open, toggle } = useSectionDisclosure("serp-snapshot");
  const t = useTranslations("projectRankTracker.keywordDetail.results");
  const sharedErrors = useSharedErrorMessages();
  const dateDisplay = useDateDisplay();
  const [mode, setMode] = useState<"one" | "compare">("one");
  const [selected, setSelected] = useState(entries[0]?.checkId ?? "");
  const [compareFrom, setCompareFrom] = useState(entries[1]?.checkId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Record<string, RetrievedResults>>(
    initialResults ? { [initialResults.checkId]: initialResults } : {},
  );
  const format = {
    date: (iso: string) =>
      formatDisplayDate(calendarDayKey(new Date(iso), timeZone), { ...dateDisplay, timeZone }),
    dateTime: (iso: string) => formatDisplayDateTime(new Date(iso), { ...dateDisplay, timeZone }),
  };
  const compareEnabled = entries.filter((entry) => entry.tier !== "none").length >= 2;
  if (entries.length === 0) return null;

  async function show(checkIds: string[]) {
    const missing = checkIds.filter((id) => id && !loaded[id]);
    if (missing.length === 0) return;
    try {
      const fetched = await loadResults(missing);
      setLoaded((current) => ({
        ...current,
        ...Object.fromEntries(fetched.map((entry) => [entry.checkId, entry])),
      }));
      setError(null);
    } catch (error) {
      const classified = classifyActionError(error);
      setError(
        classified.kind === "staleDeployment" || classified.kind === "serverComponentDigest"
          ? presentActionError(error, sharedErrors, t("loadFailed"))
          : t("loadFailed"),
      );
    }
  }

  const current = loaded[selected] ?? null;
  const earlier = loaded[compareFrom] ?? null;
  const fullEntries = entries.filter((entry) => entry.tier === "full");
  const degraded = entries.find((entry) => entry.checkId === selected)?.degradedToCountry ?? false;
  function selectCheck(id: string) {
    setSelected(id);
    void show(mode === "compare" ? [id, compareFrom] : [id]);
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <CompetitorSnapshotCard
        competitors={competitors}
        ownDomain={ownDomain}
        results={current}
        entries={entries}
        selected={selected}
        selectedFrom={mode === "compare" ? compareFrom : undefined}
        onSelect={selectCheck}
        formatDate={format.date}
        formatDateTime={format.dateTime}
        error={error}
      />
      <Card className="min-w-0 overflow-visible p-0" data-testid="retrieved-results-card" size="lg">
        <RetrievedResultsHeader
          keyword={keyword}
          sectionOpen={open}
          compareEnabled={compareEnabled}
          compareFrom={compareFrom}
          entries={entries}
          formatDate={format.date}
          formatDateTime={format.dateTime}
          mode={mode}
          onMode={(next) => {
            if (next === "compare" && !compareEnabled) return;
            setMode(next);
            void show(next === "one" ? [selected] : [selected, compareFrom]);
          }}
          onSelectFrom={(id) => {
            setCompareFrom(id);
            void show([id, selected]);
          }}
          onSelectTo={selectCheck}
          selected={selected}
          sectionToggle={<SectionChevron open={open} toggle={toggle} title={t("snapshot")} />}
        />
        <div hidden={!open}>
          {mode === "one" && current?.tier === "full" ? (
            <SnapshotDownloads keyword={keyword} results={current} />
          ) : null}
          <section
            aria-label={t("snapshot")}
            className={`${mode === "one" && current?.tier !== "full" ? "" : "h-[480px] sm:h-[520px]"} overflow-y-auto overscroll-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-solid`}
            data-testid="retrieved-results-body"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll viewport must be keyboard reachable.
            tabIndex={0}
          >
            {degraded ? (
              <div className="border-b border-border px-5 py-2">
                <CountryLevelBadge
                  ariaLabel={t("countryLevelAria", { tooltip: t("countryLevelTooltip") })}
                  label={t("countryLevel")}
                  tooltip={t("countryLevelTooltip")}
                />
              </div>
            ) : null}
            {mode === "one" &&
            current?.tier === "full" &&
            current.extension &&
            projectRef &&
            ["available", "running", "failed", "not_sent"].includes(current.extension.reason) &&
            (!current.extension.expiresAt ||
              Date.parse(current.extension.expiresAt) > Date.now()) ? (
              <div className="px-4 py-4 sm:px-5" data-testid="snapshot-extension-section">
                <SnapshotExtensionControl
                  key={current.checkId}
                  checkId={current.checkId}
                  projectRef={projectRef}
                  action={extendSnapshotAction}
                  previewAction={previewSnapshotExtensionAction}
                  extension={current.extension}
                  formatDateTime={format.dateTime}
                  onReload={async () => {
                    const fetched = await loadResults([current.checkId]);
                    setLoaded((cache) => ({
                      ...cache,
                      ...Object.fromEntries(fetched.map((entry) => [entry.checkId, entry])),
                    }));
                    const refreshed = fetched.find((entry) => entry.checkId === current.checkId);
                    return refreshed?.tier === "full" ? refreshed.extension : undefined;
                  }}
                />
              </div>
            ) : null}
            {mode === "compare" && earlier && current ? (
              <RetrievedResultsCompare
                competitors={competitors}
                from={earlier}
                formatDate={format.date}
                fullCheckDates={fullEntries.map((entry) => entry.checkedAt)}
                fullPair={
                  fullEntries.length >= 2
                    ? { from: fullEntries[1].checkId, to: fullEntries[0].checkId }
                    : null
                }
                onPickFullPair={(from, to) => {
                  setCompareFrom(from);
                  setSelected(to);
                  void show([from, to]);
                }}
                timeZone={timeZone}
                to={current}
              />
            ) : null}
            {mode === "one" && current ? (
              <RetrievedResultsOneCheck
                addCompetitorAction={addCompetitorAction}
                allTrackedCompetitorDomains={allTrackedCompetitorDomains}
                canCreateCompetitor={canCreateCompetitor}
                ownDomain={ownDomain}
                projectRef={projectRef}
                onResolved={async () => {
                  const fetched = await loadResults([current.checkId]);
                  setLoaded((cache) => ({
                    ...cache,
                    ...Object.fromEntries(fetched.map((entry) => [entry.checkId, entry])),
                  }));
                }}
                competitors={competitors}
                formatDate={format.date}
                rankingUrl={current.rankingUrl ?? null}
                results={current}
                retentionDays={retentionDays}
              />
            ) : null}
            {mode === "one" && current?.tier === "full" ? (
              <SnapshotExtensionResults
                addCompetitorAction={addCompetitorAction}
                allTrackedCompetitorDomains={allTrackedCompetitorDomains}
                canCreateCompetitor={canCreateCompetitor}
                ownDomain={ownDomain}
                projectRef={projectRef}
                results={current}
                competitors={competitors}
                formatDateTime={format.dateTime}
              />
            ) : null}
            {error ? (
              <p className="m-0 p-5 text-[12.5px] text-red-text" role="alert">
                {error}
              </p>
            ) : null}
            {(!current || (mode === "compare" && !earlier)) && !error ? (
              <p className="m-0 p-5 text-[12.5px] text-fg-muted">{t("loading")}</p>
            ) : null}
          </section>
        </div>
      </Card>
    </div>
  );
}

type RecordedCardProps = {
  history: { page: ObservationHistoryPage; snapshot: RetainedHistorySnapshot | null };
  timeZone: string;
};

export function RetrievedResultsCard(props: Readonly<CardProps | RecordedCardProps>) {
  if ("history" in props) return <RecordedResultsCard {...props} />;
  return <LegacyRetrievedResultsCard {...props} />;
}

function RecordedResultsCard({ history, timeZone }: Readonly<RecordedCardProps>) {
  const t = useTranslations("projectRankTracker.keywordDetail.recordedHistory");
  const snapshot = history.snapshot;
  if (!snapshot)
    return (
      <Card className="overflow-visible p-5" size="lg">
        <p className="m-0 text-xs text-fg-muted">{t("selectObservation")}</p>
      </Card>
    );
  if (!validHistorySnapshot(history.page, snapshot.observation.id, snapshot))
    return (
      <Card size="lg">
        <p role="alert">{t("failure.snapshot_conflict")}</p>
      </Card>
    );
  return <RetainedSnapshotCard snapshot={snapshot} timeZone={timeZone} />;
}
