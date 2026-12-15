"use client";

import { track } from "@/lib/analytics/client";
import { positionBandRange } from "@/lib/search-insights/constants";
import type { SearchInsightsSignals } from "@/lib/search-insights/queries/signals";
import { CaretRightIcon as CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { IntersectIcon as Intersect } from "@phosphor-icons/react/dist/csr/Intersect";
import { TargetIcon as Target } from "@phosphor-icons/react/dist/csr/Target";
import type { Icon } from "@phosphor-icons/react/lib";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, use } from "react";
import { useSearchInsightsDrawerHandlers } from "./drawers/useDrawerHandlers";

export type SearchInsightsSignalChipsProps = {
  /** Conversions by page. It stays beside the analytics connect card. */
  conversionsCard?: ReactNode;
  /** Slot for the optional second-source card, which is not a peer of the two chips. */
  ga4Card?: ReactNode;
  decorative?: boolean;
  namedQueryCount: number;
  onOpenBand?: () => void;
  onOpenOverlap?: () => void;
  signals?: SearchInsightsSignals;
  state?: "error" | "pending" | "ready";
};

export type SearchInsightsSignalResult =
  | { state: "error" }
  | { state: "ready"; signals: SearchInsightsSignals };

function Chip({
  count,
  decorative = false,
  icon: Glyph,
  onOpen,
  state,
  sub,
  title,
  which,
}: Readonly<{
  count?: number;
  decorative?: boolean;
  icon: Icon;
  onOpen?: () => void;
  state: "error" | "pending" | "ready";
  sub: string;
  title: string;
  which: "band" | "overlap";
}>) {
  const format = useFormatter();
  const t = useTranslations("projectSearchInsights.copy");
  const content = (
    <>
      <span className="grid h-9.5 w-9.5 shrink-0 place-items-center rounded-control bg-bg-sunken text-fg-muted">
        <Glyph aria-hidden size={19} weight="regular" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span
            className="inline-flex w-[7ch] shrink-0 font-sans tabular-nums text-ui-section"
            data-signal-number
          >
            {state === "pending" ? (
              <span
                aria-hidden
                className="h-3.5 w-full motion-safe:animate-pulse rounded-control bg-bg-sunken"
              />
            ) : null}
            {state === "ready" && count !== undefined ? format.number(count) : null}
          </span>
          <span className="text-ui-body font-semibold">
            {state === "error" ? t("signalFailedTitle", { title }) : title}
          </span>
        </span>
        <span className="text-ui-caption text-fg-muted">{sub}</span>
      </span>
      <CaretRight aria-hidden className="shrink-0 text-fg-muted" size={13} weight="regular" />
    </>
  );
  if (state !== "ready") {
    return (
      <div
        aria-busy={!decorative && state === "pending" ? "true" : undefined}
        className="flex items-center gap-3 rounded-card border border-border bg-bg-elev px-4 py-3 text-left"
      >
        {content}
      </div>
    );
  }
  return (
    <button
      className="flex items-center gap-3 rounded-card border border-border bg-bg-elev px-4 py-3 text-left hover:border-border-control-hover"
      onClick={() => {
        track("search_insights_chip_opened", { which });
        onOpen?.();
      }}
      type="button"
    >
      {content}
    </button>
  );
}

export function SearchInsightsSignalChips({
  conversionsCard,
  decorative = false,
  ga4Card,
  namedQueryCount,
  onOpenBand,
  onOpenOverlap,
  state = "ready",
  signals,
}: Readonly<SearchInsightsSignalChipsProps>) {
  const drawers = useSearchInsightsDrawerHandlers();
  const t = useTranslations("projectSearchInsights.copy");
  const bandCount = signals?.bandCount;
  const overlapCount = signals?.overlapCount;
  return (
    <div className="grid grid-cols-1 items-stretch gap-2.5 md:grid-cols-2">
      {/* The band is named, not nicknamed: the number cannot mean two things, the jargon can. */}
      <Chip
        count={bandCount}
        decorative={decorative}
        icon={Target}
        onOpen={
          onOpenBand ??
          (bandCount === undefined
            ? undefined
            : () => drawers.openList("band", bandCount, namedQueryCount))
        }
        state={state}
        sub={t("signalBandSub")}
        title={t("queriesAtPositions", { range: positionBandRange() })}
        which="band"
      />
      <Chip
        count={overlapCount}
        decorative={decorative}
        icon={Intersect}
        onOpen={
          onOpenOverlap ??
          (overlapCount === undefined
            ? undefined
            : () => drawers.openList("overlap", overlapCount, namedQueryCount))
        }
        state={state}
        sub={t("signalOverlapSub")}
        title={t("signalOverlapTitle")}
        which="overlap"
      />
      {ga4Card ? <div className="empty:hidden md:col-span-2">{ga4Card}</div> : null}
      {conversionsCard ? <div className="empty:hidden md:col-span-2">{conversionsCard}</div> : null}
    </div>
  );
}

export function SearchInsightsSignalChipsResolver({
  conversionsCard,
  ga4Card,
  namedQueryCount,
  result,
}: Readonly<{
  conversionsCard?: ReactNode;
  ga4Card?: ReactNode;
  namedQueryCount: number;
  result: Promise<SearchInsightsSignalResult>;
}>) {
  const settled = use(result);
  return settled.state === "ready" ? (
    <SearchInsightsSignalChips
      conversionsCard={conversionsCard}
      ga4Card={ga4Card}
      namedQueryCount={namedQueryCount}
      signals={settled.signals}
    />
  ) : (
    <SearchInsightsSignalChips
      conversionsCard={conversionsCard}
      ga4Card={ga4Card}
      namedQueryCount={namedQueryCount}
      state="error"
    />
  );
}
