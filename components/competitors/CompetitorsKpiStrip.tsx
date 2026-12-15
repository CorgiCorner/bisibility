"use client";

import { StatTile } from "@/components/ui/StatTile";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import type { CompetitorMarket } from "@/lib/competitors/types";
import { competitorWorkspaceHref } from "@/lib/competitors/workspace-navigation";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

type CompetitorsKpiStripProps = {
  activeViewId: string | null;
  market: CompetitorMarket;
  projectRef: string;
  scope: CompetitorScope | null;
};

export function CompetitorsKpiStrip({
  activeViewId,
  market,
  projectRef,
  scope,
}: Readonly<CompetitorsKpiStripProps>) {
  const t = useTranslations("projectCompetitors.ui.kpi");
  const uiT = useTranslations("projectCompetitors.ui");
  const format = useFormatter();
  const summary = market.summary;
  if (!summary) return null;

  const isRankedSov = market.dataState === "ranked" && summary.yourShareOfVoice !== null;
  const yourSov = isRankedSov ? Math.round(summary.yourShareOfVoice ?? 0) : null;
  const topRival = summary.topRival;
  const topRivalSov =
    isRankedSov && topRival?.shareOfVoice != null ? Math.round(topRival.shareOfVoice) : null;

  let sovCaption: string | undefined;
  if (isRankedSov && topRival && topRivalSov !== null && yourSov !== null) {
    const diff = yourSov - topRivalSov;
    sovCaption =
      diff >= 0
        ? t("leadingBy", { diff, domain: topRival.label })
        : t("behindBy", { diff: Math.abs(diff), domain: topRival.label, rivalSov: topRivalSov });
  }

  const overlapPct =
    market.checkedKeywordCount > 0
      ? Math.round((summary.sharedWithYouCount / market.checkedKeywordCount) * 100)
      : 0;

  const gapHref = (outcome: string) =>
    competitorWorkspaceHref(projectRef, {
      outcome,
      scope,
      tab: "gap",
      viewId: activeViewId,
    });

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatTile
        caption={sovCaption}
        density="compact"
        empty={yourSov === null}
        label={t("yourSov")}
        source={
          summary.yourRankInSet
            ? t("rankInSet", { rank: summary.yourRankInSet, total: market.shares.length })
            : undefined
        }
        value={yourSov !== null ? `${format.number(yourSov)}%` : uiT("notAvailable")}
      />

      <StatTile
        caption={t("mutualOverlapCaption", {
          checked: market.checkedKeywordCount,
          percent: overlapPct,
        })}
        density="compact"
        empty={market.checkedKeywordCount === 0}
        label={t("mutualOverlap")}
        value={format.number(summary.sharedWithYouCount)}
      />

      <StatTile
        caption={
          summary.quickWinCount > 0 ? (
            <Link className="text-accent-text hover:underline" href={gapHref("quick_wins")}>
              {t("quickWinsCount", { count: summary.quickWinCount })}
            </Link>
          ) : undefined
        }
        density="compact"
        label={t("outcomes")}
        value=""
        valueNode={
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-sans text-[13px] font-semibold tabular-nums">
            <Link className="text-green-text hover:underline" href={gapHref("winning")}>
              {format.number(summary.winningCount)}
            </Link>
            <span className="text-fg-muted">/</span>
            <Link className="text-red-text hover:underline" href={gapHref("losing")}>
              {format.number(summary.losingCount)}
            </Link>
            <span className="text-fg-muted">/</span>
            <Link className="text-yellow-text hover:underline" href={gapHref("missing")}>
              {format.number(summary.missingCount)}
            </Link>
            <span className="text-[11px] font-normal text-fg-muted">
              {t("outcomesBreakdown", {
                losing: summary.losingCount,
                missing: summary.missingCount,
                winning: summary.winningCount,
              })}
            </span>
          </div>
        }
      />

      <StatTile
        caption={
          summary.yourRankedCount > 0
            ? `${t("avgPositionCaption", { ranked: summary.yourRankedCount })}${
                summary.bestRivalAvgPosition !== null
                  ? ` · ${t("bestRivalAvg", { rank: summary.bestRivalAvgPosition })}`
                  : ""
              }`
            : undefined
        }
        density="compact"
        empty={summary.yourAvgPosition === null}
        label={t("avgPosition")}
        value={
          summary.yourAvgPosition !== null
            ? `#${summary.yourAvgPosition.toFixed(1)}`
            : uiT("notAvailable")
        }
      />
    </div>
  );
}
