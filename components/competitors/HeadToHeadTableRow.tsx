"use client";

import { type RowActionItem, RowActionsMenu } from "@/components/ui/RowActionsMenu";
import { TagChip } from "@/components/ui/TagChip";
import type { ProjectedHeadToHeadRow } from "@/lib/competitors/head-to-head-view";
import type { CompetitorColumn } from "@/lib/competitors/types";
import { appPath, type ProjectRef } from "@/lib/routing/app-path";
import { cn } from "@/lib/ui/cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { HeadToHeadRankPill } from "./HeadToHeadRankPill";

type HeadToHeadTableRowProps = {
  columns: readonly CompetitorColumn[];
  gridTemplateColumns: string;
  isLast: boolean;
  projectRef?: ProjectRef;
  rivalDomain: string;
  row: ProjectedHeadToHeadRow;
  showBestRivalCol: boolean;
};

type CompetitorTranslations = ReturnType<typeof useTranslations<"projectCompetitors.ui">>;

function formatGap(gap: number | null, t: CompetitorTranslations) {
  if (gap === null) return t("notAvailable");
  return gap > 0 ? t("positiveNumber", { value: gap }) : t("number", { value: gap });
}

function gapColor(gap: number | null) {
  if (gap === null) return "var(--fg-muted)";
  if (gap > 0) return "var(--green)";
  if (gap < 0) return "var(--red)";
  return "var(--fg-muted)";
}

export function HeadToHeadTableRow({
  columns,
  gridTemplateColumns,
  isLast,
  projectRef,
  rivalDomain,
  row,
  showBestRivalCol,
}: Readonly<HeadToHeadTableRowProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const gapT = useTranslations("projectCompetitors.ui.gapToolbar");
  const router = useRouter();
  const format = useFormatter();

  const targetDomain = rivalDomain || row.bestCompetitorDomain;
  const rankTrackerHref = projectRef
    ? /^kw_[a-z0-9]+$/iu.test(row.id)
      ? appPath(projectRef, "rank-tracker", row.id)
      : `${appPath(projectRef, "rank-tracker")}?q=${encodeURIComponent(row.keyword)}`
    : null;
  const actions: RowActionItem[] = projectRef
    ? [
        {
          label: t("openKeywordInRankTracker", { keyword: row.keyword }),
          onSelect: () => {
            if (rankTrackerHref) router.push(rankTrackerHref);
          },
        },
        ...(targetDomain
          ? [
              {
                label: t("inspectDomainOverview", { domain: targetDomain }),
                onSelect: () =>
                  router.push(
                    `${appPath(projectRef, "domain-overview")}?domain=${encodeURIComponent(targetDomain)}`,
                  ),
              },
              {
                label: `${gapT("openBacklinks")}: ${targetDomain}`,
                onSelect: () =>
                  router.push(
                    `${appPath(projectRef, "backlinks")}?target=${encodeURIComponent(targetDomain)}&scope=site`,
                  ),
              },
            ]
          : []),
      ]
    : [];

  return (
    <div
      className={cn(
        "grid items-center gap-x-2.5 border-border px-4.5 py-2.5",
        !isLast && "border-b",
      )}
      style={{ gridTemplateColumns }}
    >
      <div className="min-w-0">
        {rankTrackerHref ? (
          <Link
            className="block truncate text-[13px] font-medium text-fg hover:text-accent-text hover:underline"
            href={rankTrackerHref}
            title={t("openKeywordInRankTracker", { keyword: row.keyword })}
          >
            {row.keyword}
          </Link>
        ) : (
          <span className="block truncate text-[13px] font-medium">{row.keyword}</span>
        )}
        {row.tags.length > 0 || row.isQuickWin ? (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {row.isQuickWin ? (
              <span className="rounded-full bg-bg-subtle px-1.5 py-px text-[10px] font-medium text-accent-text">
                {gapT("quickWinBadge")}
              </span>
            ) : null}
            {row.tags.slice(0, 2).map((tag) => (
              <TagChip key={tag} label={tag} />
            ))}
          </div>
        ) : null}
      </div>
      <span className="text-right font-mono text-xs tabular-nums text-fg-muted">
        {row.volume !== null ? format.number(row.volume) : t("notAvailable")}
      </span>
      {columns.map((column, colIndex) => {
        const focused = Boolean(rivalDomain && column.domain === rivalDomain);
        return (
          <div
            className={cn(focused && "rounded-control bg-bg-subtle px-1.5 py-0.5")}
            key={column.domain}
          >
            <HeadToHeadRankPill
              confirmedAbsent={colIndex === 0 ? row.ownConfirmedAbsent : false}
              isOwn={colIndex === 0}
              rank={row.ranks[column.domain] ?? null}
            />
          </div>
        );
      })}
      {showBestRivalCol ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <HeadToHeadRankPill rank={row.bestCompetitorRank} />
          {row.bestCompetitorDomain ? (
            <span className="truncate text-[11px] text-fg-muted">{row.bestCompetitorDomain}</span>
          ) : null}
        </div>
      ) : null}
      <span
        className="text-right font-sans tabular-nums text-xs font-semibold"
        style={{ color: gapColor(row.gap) }}
      >
        {row.outcome === "missing" ? gapT("missingBadge") : formatGap(row.gap, t)}
      </span>
      {projectRef ? (
        <div className="flex justify-end">
          <RowActionsMenu
            ariaLabel={t("actionsFor", { domain: row.keyword })}
            items={actions}
            size="xs"
          />
        </div>
      ) : null}
    </div>
  );
}
