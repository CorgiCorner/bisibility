"use client";

import type { RetrievedResults, RetrievedRow } from "@/lib/checks/contract";
import { gapBlock } from "@/lib/checks/retrieved-results-model";
import { matchingCompetitor, type TrackedCompetitor } from "@/lib/competitors/serp-comparison";
import { useTranslations } from "next-intl";
import { type RefObject, useCallback, useRef, useState } from "react";
import { type AddSerpCompetitorAction, SerpRowCompetitorControl } from "./SerpRowCompetitorControl";

const ROW_HEIGHT = 65;
const CONTEXT_ROWS = 3;

type LadderProps = {
  addCompetitorAction?: AddSerpCompetitorAction;
  allTrackedCompetitorDomains?: readonly string[];
  canCreateCompetitor?: boolean;
  competitors?: readonly TrackedCompetitor[];
  ownDomain?: string;
  projectRef?: string;
  results: Extract<RetrievedResults, { tier: "full" }>;
  trackedRef?: RefObject<HTMLLIElement | null>;
  startRank?: number;
  storedGaps?: boolean;
};

function rowLabel(
  row: RetrievedRow,
  t: ReturnType<typeof useTranslations<"projectRankTracker.keywordDetail.results">>,
) {
  const target = row.url ?? row.domain;
  return row.tracked
    ? t("yourResultAria", { position: row.position, target })
    : t("resultAria", { position: row.position, target });
}

function LadderRow({
  addCompetitorAction,
  allTrackedCompetitorDomains,
  canCreateCompetitor,
  competitor,
  locallyTracked,
  onTracked,
  ownDomain,
  projectRef,
  row,
  trackedRef,
}: Readonly<{
  addCompetitorAction?: AddSerpCompetitorAction;
  allTrackedCompetitorDomains?: readonly string[];
  canCreateCompetitor?: boolean;
  competitor?: TrackedCompetitor;
  locallyTracked: ReadonlySet<string>;
  onTracked: (domain: string) => void;
  ownDomain?: string;
  projectRef?: string;
  row: RetrievedRow;
  trackedRef?: RefObject<HTMLLIElement | null>;
}>) {
  const t = useTranslations("projectRankTracker.keywordDetail.results");
  return (
    <li
      aria-label={rowLabel(row, t)}
      className={`relative grid list-none min-h-[64px] grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-4 py-2.5 last:border-b-0 sm:gap-3 sm:px-6 ${row.tracked ? "bg-bg-sunken font-medium" : ""}`}
      data-tracked={row.tracked ? "true" : undefined}
      ref={row.tracked ? trackedRef : undefined}
    >
      <span
        className={`font-sans tabular-nums text-[12px] ${row.tracked ? "font-semibold text-fg" : "text-fg-muted"}`}
      >
        {t("position", { position: row.position })}
      </span>
      <span className="min-w-0">
        {row.url ? (
          <a
            className="block truncate text-[13px] font-medium text-fg hover:text-accent-text"
            href={row.url}
            rel="noreferrer noopener"
            target="_blank"
          >
            {row.title ?? row.domain}
          </a>
        ) : (
          <span className="block truncate text-[13px] font-medium text-fg">
            {row.title ?? row.domain}
          </span>
        )}
        <span className="mt-0.5 block truncate font-sans tabular-nums text-[11px] text-fg-muted">
          {row.domain}
        </span>
      </span>
      <SerpRowCompetitorControl
        addCompetitorAction={addCompetitorAction}
        allTrackedCompetitorDomains={allTrackedCompetitorDomains}
        canCreateCompetitor={canCreateCompetitor}
        competitor={competitor}
        competitorLabel={t("competitor")}
        domain={row.domain || (row.url ?? "")}
        locallyTracked={locallyTracked}
        onTracked={onTracked}
        ownDomain={ownDomain}
        projectRef={projectRef}
        rowTracked={row.tracked}
        trackLabel={t("trackCompetitor")}
        trackingLabel={t("trackingCompetitor")}
        yourSiteLabel={t("yourSite")}
      />
    </li>
  );
}

export function RetrievedResultsLadder({
  addCompetitorAction,
  allTrackedCompetitorDomains = [],
  canCreateCompetitor = false,
  competitors = [],
  ownDomain,
  projectRef,
  results,
  trackedRef,
  startRank = 1,
  storedGaps = false,
}: Readonly<LadderProps>) {
  const t = useTranslations("projectRankTracker.keywordDetail.results");
  const scrollerRef = useRef<HTMLElement | null>(null);
  const [locallyTracked, setLocallyTracked] = useState<ReadonlySet<string>>(() => new Set());
  const gap = gapBlock({
    requestedDepth: results.requestedDepth,
    retrievedPositions: results.retrievedPositions,
    stoppedAtResult: results.stoppedAtResult,
  });
  const rowsByRank = new Map(results.rows.map((row) => [row.position, row]));
  // Pagination offsets can exceed continuous organic ranks after short pages.
  const firstRank = Math.min(startRank, ...rowsByRank.keys());
  const endRank = Math.max(
    results.requestedDepth ?? results.retrievedPositions,
    ...rowsByRank.keys(),
  );
  const positions = Array.from(
    { length: Math.max(0, endRank - firstRank + 1) },
    (_, index) => firstRank + index,
  );
  const trackedIndex = positions.findIndex((position) => rowsByRank.get(position)?.tracked);
  const openAtTracked = useCallback(
    (node: HTMLElement | null) => {
      scrollerRef.current = node;
      if (node && trackedIndex >= 0)
        node.scrollTop = Math.max(0, trackedIndex * ROW_HEIGHT - CONTEXT_ROWS * ROW_HEIGHT);
    },
    [trackedIndex],
  );

  return (
    <section
      aria-label={t("ladderAria")}
      className="max-h-[420px] overflow-y-auto"
      key={results.checkId}
      ref={openAtTracked}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users need one tab stop for the scroll region instead of every result link
      tabIndex={0}
    >
      <ul className="m-0 list-none p-0">
        {positions.map((position) => {
          const row = rowsByRank.get(position);
          if (row)
            return (
              <LadderRow
                addCompetitorAction={addCompetitorAction}
                allTrackedCompetitorDomains={allTrackedCompetitorDomains}
                canCreateCompetitor={canCreateCompetitor}
                competitor={matchingCompetitor(row.domain, competitors)}
                key={`${row.position}-${row.domain}`}
                locallyTracked={locallyTracked}
                onTracked={(domain) => setLocallyTracked((prev) => new Set([...prev, domain]))}
                ownDomain={ownDomain}
                projectRef={projectRef}
                row={row}
                trackedRef={trackedRef}
              />
            );
          const message = storedGaps
            ? "missingStoredRank"
            : results.stoppedAtResult && position > results.retrievedPositions
              ? "missingStoppedRank"
              : "missingRank";
          return (
            <li
              key={`missing-${position}`}
              className="list-none border-b border-border bg-bg-sunken px-4 py-3 text-xs text-fg-muted last:border-b-0 sm:px-6"
            >
              {t(message, { position })}
            </li>
          );
        })}
      </ul>
      {gap ? (
        <div className="m-3 rounded-control border border-dashed border-border bg-bg-sunken p-3">
          <p className="m-0 font-sans tabular-nums text-[11px] font-medium uppercase text-fg-muted">
            {t("gapPositions", { end: gap.end, start: gap.start })}
          </p>
          <p className="m-0 mt-1 font-sans tabular-nums text-[11px] text-fg-muted">
            {t("notRetrieved", { count: gap.count })}
          </p>
          <p className="m-0 mt-2 text-[12px] leading-5 text-fg-muted">
            {gap.kind === "stopped" ? t("gapStopped") : t("gapUnknown")}
          </p>
        </div>
      ) : null}
    </section>
  );
}
