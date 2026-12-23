export type RankedKeywordRow = {
  keyword: string;
  position: number | null;
  searchVolume: number | null;
  estimatedTraffic: number | null;
  cpcCents: number | null;
  difficulty: number | null;
  intent: "informational" | "navigational" | "commercial" | "transactional" | null;
  rankingUrl: string | null;
  serpFeatures: string[];
  rankAbsoluteDelta: number | null; // previous rankAbsolute minus current rankAbsolute
  rankAbsolute: number | null;
};

export type RankedKeywordsPage = {
  /** Raw provider items consumed by this offset page, before malformed rows are dropped. */
  consumedCount: number;
  /** Organic keywords in positions 1 to 10 for the whole domain, when the provider counts them. */
  pageOneCount?: number | null;
  /** Keywords in positions 1 to 3, when the provider reports the split. */
  topThreeCount?: number | null;
  rows: RankedKeywordRow[];
  totalCount: number | null;
  costCents: number;
};
