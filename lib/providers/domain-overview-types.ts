import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import type { SerpRankLocation } from "@/lib/serp/location";

export type DomainRankMetrics = {
  count: number | null;
  estimatedTrafficCostCents: number | null;
  etv: number | null;
  isDown: number;
  isLost: number;
  isNew: number;
  isUp: number;
  pos1: number;
  pos11_20: number;
  pos21_30: number;
  pos2_3: number;
  pos31_40: number;
  pos41_50: number;
  pos4_10: number;
  pos51_60: number;
  pos61_70: number;
  pos71_80: number;
  pos81_90: number;
  pos91_100: number;
};

export type DomainOverviewResult = {
  costCents: number;
  metrics: DomainRankMetrics | null;
  sourceSnapshotAt: string | null;
};

export type HistoricalOverviewRow = { metrics: DomainRankMetrics; month: number; year: number };
export type HistoricalOverviewResult = { costCents: number; rows: HistoricalOverviewRow[] };

export type RelevantPageRow = {
  etv: number | null;
  /** Legacy contract field; no per-page comparison source, so current results return null. */
  etvDeltaPct: number | null;
  keywordCount: number | null;
  path: string;
  /** Validated origin+path retained when the provider returned an absolute page address. */
  url?: string | null;
  /** Legacy contract field; relevant_pages has no keyword identity, so current results return null. */
  topKeyword: string | null;
  /** Legacy contract field; position buckets do not identify a keyword, so current results return null. */
  topKeywordPosition: number | null;
};

export type RelevantPagesResult = {
  /** Raw provider items consumed by this offset page, before malformed rows are dropped. */
  consumedCount: number;
  costCents: number;
  rows: RelevantPageRow[];
  totalCount: number;
};

export type DomainOverviewInput = {
  attribution?: ProviderRequestAttribution;
  includeSubdomains: boolean;
  languageCode?: string;
  location: SerpRankLocation;
  locationCode?: number;
  tag?: string;
  target: string;
};

export type HistoricalRankOverviewInput = DomainOverviewInput & {
  dateFrom?: string;
  dateTo?: string;
};

export type RelevantPagesInput = DomainOverviewInput & {
  limit: number;
  offset: number;
};

export type OrganicCompetitorRow = {
  avgPosition: number | null;
  domain: string;
  estimatedTraffic: number | null;
  etv: number | null;
  intersections: number;
  organicKeywords: number | null;
  visibilityOverlapPct: number | null;
};

export type OrganicCompetitorsInput = DomainOverviewInput & {
  limit: number;
  targetKeywordsCount?: number | null;
};

export type OrganicCompetitorsResult = {
  costCents: number;
  rows: OrganicCompetitorRow[];
  totalCount: number;
};
