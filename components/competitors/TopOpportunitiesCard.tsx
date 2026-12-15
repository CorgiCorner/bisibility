"use client";

import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { tableHeaderBorderClassName } from "@/components/ui/table-header-styles";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import type { CompetitorMarket } from "@/lib/competitors/types";
import { competitorWorkspaceHref } from "@/lib/competitors/workspace-navigation";
import { appPath } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import { ArrowRightIcon as ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { HeadToHeadRankPill } from "./HeadToHeadRankPill";

type TopOpportunitiesCardProps = {
  activeViewId: string | null;
  market: CompetitorMarket;
  projectRef: string;
  scope: CompetitorScope | null;
};

export function TopOpportunitiesCard({
  activeViewId,
  market,
  projectRef,
  scope,
}: Readonly<TopOpportunitiesCardProps>) {
  const t = useTranslations("projectCompetitors.ui.topOpportunities");
  const uiT = useTranslations("projectCompetitors.ui");
  const gapT = useTranslations("projectCompetitors.ui.gapToolbar");
  const format = useFormatter();

  const opportunities = market.rows
    .filter((row) => row.isQuickWin || row.outcome === "missing" || row.outcome === "losing")
    .sort((a, b) => {
      const aPriority = a.isQuickWin ? 2 : a.outcome === "missing" ? 1 : 0;
      const bPriority = b.isQuickWin ? 2 : b.outcome === "missing" ? 1 : 0;
      if (aPriority !== bPriority) return bPriority - aPriority;
      const volDiff = (b.volume ?? -1) - (a.volume ?? -1);
      if (volDiff !== 0) return volDiff;
      return (a.bestCompetitorRank ?? 999) - (b.bestCompetitorRank ?? 999);
    })
    .slice(0, 5);

  if (opportunities.length === 0) return null;

  const gapHref = competitorWorkspaceHref(projectRef, {
    scope,
    tab: "gap",
    viewId: activeViewId,
  });

  return (
    <Card className="overflow-hidden p-0" size="md">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5">
        <div className="min-w-0">
          <SectionTitle>{t("title")}</SectionTitle>
          <p className="m-0 mt-0.5 text-[12px] text-fg-muted">{t("subtitle")}</p>
        </div>
        <Link
          className="inline-flex min-h-8 items-center gap-1.5 rounded-control border border-border-control bg-bg-elev px-3 text-xs font-semibold text-fg hover:border-border-control-hover hover:text-accent-text"
          href={gapHref}
        >
          <span>{t("viewAllGap")}</span>
          <ArrowRight aria-hidden size={12} weight="regular" />
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-left text-[13px]">
          <thead>
            <tr
              className={cn(
                tableHeaderBorderClassName,
                "bg-bg-sunken font-sans text-[10px] uppercase text-fg-muted tabular-nums",
              )}
            >
              <th className="px-4.5 py-2.5 font-medium">{uiT("keyword")}</th>
              <th className="px-3 py-2.5 text-right font-medium">{gapT("volume")}</th>
              <th className="px-3 py-2.5 font-medium">{uiT("you")}</th>
              <th className="px-3 py-2.5 font-medium">{gapT("bestRival")}</th>
              <th className="px-4.5 py-2.5 text-right font-medium">{uiT("gap")}</th>
            </tr>
          </thead>
          <tbody>
            {opportunities.map((row) => (
              <tr className="border-border border-t" key={row.id}>
                <td className="px-4.5 py-2.5 font-medium text-fg">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      className="hover:text-accent-text hover:underline"
                      href={`${appPath(projectRef, "rank-tracker")}?q=${encodeURIComponent(row.keyword)}`}
                    >
                      {row.keyword}
                    </Link>
                    {row.isQuickWin ? (
                      <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-[10.5px] font-medium text-accent-text">
                        {gapT("quickWinBadge")}
                      </span>
                    ) : row.outcome === "missing" ? (
                      <span className="rounded-full bg-bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-fg-muted">
                        {gapT("missingBadge")}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-fg-muted">
                  {row.volume !== null && row.volume !== undefined
                    ? format.number(row.volume)
                    : uiT("notAvailable")}
                </td>
                <td className="px-3 py-2.5">
                  <HeadToHeadRankPill
                    confirmedAbsent={row.ownConfirmedAbsent}
                    isOwn
                    rank={row.ownRank ?? null}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <HeadToHeadRankPill rank={row.bestCompetitorRank ?? null} />
                    {row.bestCompetitorDomain ? (
                      <span className="truncate text-xs text-fg-muted">
                        {row.bestCompetitorDomain}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-4.5 py-2.5 text-right font-sans text-xs font-semibold tabular-nums text-red-text">
                  {row.gap !== null
                    ? row.gap > 0
                      ? uiT("positiveNumber", { value: row.gap })
                      : uiT("number", { value: row.gap })
                    : gapT("missingBadge")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
