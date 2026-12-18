"use client";

import type { DataTableColumn } from "@/components/ui/data-table/data-table-types";
import { StatusChip } from "@/components/ui/StatusChip";
import type { KeywordRow } from "@/lib/queries/keyword-row-types";
import {
  compareGap,
  type RankTrackerCompetitorComparison,
  yourKeywordPosition,
} from "@/lib/queries/rank-tracker-competitor-compare-model";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/dist/csr/ArrowUpRight";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

function RivalPositionCell({
  comparison,
  row,
}: Readonly<{ comparison: RankTrackerCompetitorComparison; row: KeywordRow }>) {
  const t = useTranslations("projectRankTracker.competitorCompare");
  const format = useFormatter();
  const fact = comparison.factsByKeywordId[row.id];
  if (fact && !fact.inMarket) {
    return <span className="text-[11px] text-fg-muted">{t("notInMarket")}</span>;
  }
  if (!fact || fact.position === null) {
    return <span className="font-sans tabular-nums text-fg-muted">-</span>;
  }
  const label = `#${format.number(fact.position)}`;
  if (!fact.url) {
    return <span className="font-sans font-medium tabular-nums text-fg">{label}</span>;
  }
  return (
    <a
      className="inline-flex items-center gap-1 font-sans font-medium tabular-nums text-fg hover:text-accent-text hover:underline"
      href={fact.url}
      rel="noreferrer noopener"
      target="_blank"
      title={fact.url}
    >
      {label}
      <ArrowUpRight aria-hidden className="text-fg-muted" size={11} weight="regular" />
    </a>
  );
}

function RivalGapCell({
  comparison,
  row,
}: Readonly<{ comparison: RankTrackerCompetitorComparison; row: KeywordRow }>) {
  const t = useTranslations("projectRankTracker.competitorCompare");
  const format = useFormatter();
  const fact = comparison.factsByKeywordId[row.id];
  if (fact && !fact.inMarket) {
    return <span className="font-sans tabular-nums text-fg-muted">-</span>;
  }
  const yours = yourKeywordPosition(row);
  const theirs = fact?.position ?? null;
  const gap = compareGap(yours, theirs);
  if (gap !== null) {
    if (gap > 0) return <StatusChip label={`+${format.number(gap)}`} size="sm" tone="positive" />;
    if (gap < 0) return <StatusChip label={format.number(gap)} size="sm" tone="critical" />;
    return <StatusChip label={t("tied")} size="sm" tone="neutral" />;
  }
  if (theirs !== null && yours === null) {
    return <StatusChip label={t("rivalOnly")} size="sm" tone="critical" />;
  }
  if (yours !== null && theirs === null) {
    return <StatusChip label={t("onlyYou")} size="sm" tone="positive" />;
  }
  return <span className="font-sans tabular-nums text-fg-muted">-</span>;
}

export function useKeywordCompetitorColumns(
  columns: readonly DataTableColumn<KeywordRow>[],
  comparison: RankTrackerCompetitorComparison | null | undefined,
) {
  const t = useTranslations("projectRankTracker.competitorCompare");
  return useMemo(() => {
    if (!comparison) return columns;
    const rivalLabel = comparison.competitor.label || comparison.competitor.domain;
    const rivalColumns: DataTableColumn<KeywordRow>[] = [
      {
        accessorFn: (row) => comparison.factsByKeywordId[row.id]?.position ?? null,
        cell: ({ row }) => <RivalPositionCell comparison={comparison} row={row.original} />,
        header: rivalLabel,
        id: "competitorPosition",
        meta: { align: "end", title: comparison.competitor.domain },
        minSize: 112,
        size: 136,
      },
      {
        accessorFn: (row) =>
          compareGap(
            yourKeywordPosition(row),
            comparison.factsByKeywordId[row.id]?.position ?? null,
          ),
        cell: ({ row }) => <RivalGapCell comparison={comparison} row={row.original} />,
        header: t("gap"),
        id: "competitorGap",
        meta: { align: "end", title: t("gapTitle") },
        minSize: 108,
        size: 128,
      },
    ];
    const result = [...columns];
    const posIndex = result.findIndex((col) => col.id === "position");
    result.splice(posIndex >= 0 ? posIndex + 1 : result.length, 0, ...rivalColumns);
    return result;
  }, [columns, comparison, t]);
}
