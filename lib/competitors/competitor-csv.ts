import { csvRow } from "@/lib/ui/csv";
import { downloadTextFile } from "@/lib/ui/download";
import type { CompetitorMarket, HeadToHeadRow } from "./types";

export function competitorMarketCsv(
  market: CompetitorMarket,
  rowsOverride?: readonly HeadToHeadRow[],
) {
  const tableRows = rowsOverride ?? market.rows;
  const rows = [
    csvRow(["section", "market_location", "market_device", "market_engine"]),
    csvRow(["market", market.location, market.device, market.engine]),
    "",
    csvRow([
      "section",
      "domain",
      "shared_keywords",
      "share_of_voice",
      "avg_position",
      "top3_count",
      "top10_count",
    ]),
    ...market.shares.map((share) =>
      csvRow([
        "share_of_voice",
        share.domain,
        share.sharedKeywords,
        share.shareOfVoice,
        share.avgPosition ?? null,
        share.top3Count ?? null,
        share.top10Count ?? null,
      ]),
    ),
    "",
    csvRow([
      "keyword",
      ...market.columns.map((column) => column.domain),
      "gap",
      "volume",
      "best_competitor",
      "best_competitor_rank",
      "outcome",
      "quick_win",
    ]),
    ...tableRows.map((row) =>
      csvRow([
        row.keyword,
        ...market.columns.map((column) => row.ranks[column.domain] ?? null),
        row.gap,
        row.volume ?? null,
        row.bestCompetitorDomain ?? null,
        row.bestCompetitorRank ?? null,
        row.outcome ?? null,
        typeof row.isQuickWin === "boolean" ? (row.isQuickWin ? "true" : "false") : null,
      ]),
    ),
  ];
  return `${rows.join("\n")}\n`;
}

export function competitorDownloadName(market: CompetitorMarket) {
  const slug = [market.location, market.device, market.engine]
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `competitors-${slug}.csv`;
}

export function downloadCompetitorMarketCsv(
  market: CompetitorMarket,
  rowsOverride?: readonly HeadToHeadRow[],
) {
  downloadTextFile(
    competitorMarketCsv(market, rowsOverride),
    competitorDownloadName(market),
    "text/csv;charset=utf-8",
  );
}
