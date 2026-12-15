import { normalizeDomain } from "@/lib/domains/normalize";
import { z } from "zod";

const domainPattern =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export const normalizeCompetitorDomain = normalizeDomain;

const domainSchema = z
  .string()
  .trim()
  .min(1, "Add a domain.")
  .transform((value, context) => {
    const domain = normalizeCompetitorDomain(value);
    if (!domain || !domainPattern.test(domain)) {
      context.addIssue({ code: "custom", message: "Use a valid bare domain." });
      return z.NEVER;
    }
    return domain;
  });

const labelSchema = z
  .string()
  .trim()
  .max(80, "Keep the label under 80 characters.")
  .optional()
  .transform((value) => value || undefined);

export const addManagedCompetitorSchema = z.object({
  domain: domainSchema,
  label: labelSchema,
  projectId: z.string().trim().min(1),
});

export const renameManagedCompetitorSchema = z.object({
  competitorId: z.string().trim().min(1),
  label: z.string().trim().min(1, "Add a label.").max(80, "Keep the label under 80 characters."),
  projectId: z.string().trim().min(1),
});

export const removeManagedCompetitorSchema = z.object({
  competitorId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
});

export type AddManagedCompetitorInput = z.input<typeof addManagedCompetitorSchema>;
export type RenameManagedCompetitorInput = z.input<typeof renameManagedCompetitorSchema>;

export type CompetitorKind = "You" | "Managed";

export type ManagedCompetitor = {
  aliases?: string[];
  domain: string;
  excludedNames?: string[];
  id: string;
  initials: string;
  label: string;
  source?: "manual" | "suggested";
};

export type CompetitorColumn = {
  domain: string;
  id?: string;
  kind: CompetitorKind;
  label: string;
};

export type CompetitorShare = {
  color: string;
  domain: string;
  id?: string;
  initials: string;
  kind: CompetitorKind;
  label: string;
  shareOfVoice: number | null;
  sharedKeywords: number;
  avgPosition?: number | null;
  rankedKeywords?: number;
  sharedWithYouCount?: number;
  top3Count?: number;
  top10Count?: number;
  aheadOfYouCount?: number;
  behindYouCount?: number;
};

export type HeadToHeadOutcome =
  | "winning"
  | "tying"
  | "losing"
  | "missing"
  | "only_you"
  | "unranked";

export type HeadToHeadRow = {
  gap: number | null;
  id: string;
  keyword: string;
  ownConfirmedAbsent?: boolean;
  ranks: Record<string, number | null>;
  rivalConfirmedAbsent?: Record<string, boolean>;
  volume?: number | null;
  tags?: string[];
  checkedAt?: string | null;
  ownRank?: number | null;
  bestCompetitorRank?: number | null;
  bestCompetitorDomain?: string | null;
  outcome?: HeadToHeadOutcome;
  isQuickWin?: boolean;
};

export type CompetitorMarketSummary = {
  yourShareOfVoice: number | null;
  yourRankInSet: number | null;
  topRival: { domain: string; id?: string; label: string; shareOfVoice: number | null } | null;
  yourAvgPosition: number | null;
  yourRankedCount: number;
  bestRivalAvgPosition: number | null;
  sharedWithYouCount: number;
  winningCount: number;
  tyingCount: number;
  losingCount: number;
  missingCount: number;
  quickWinCount: number;
  onlyYouCount: number;
};

export type CompetitorPositionBucket = "all" | "top3" | "top10";

export type CompetitorFilter = {
  excludedKeywordIds: string[];
  position: CompetitorPositionBucket;
  tag: string | null;
};

export type CompetitorObservation = {
  checkedAt?: string | null;
  completed: boolean;
  id: string;
  keyword: string;
  ranked: boolean;
  ranks: Record<string, number | null>;
  tags: string[];
  volume: number | null;
  /** Minimized qualification of the same immutable observation, not raw provider evidence. */
  quality?: import("@/lib/rank-measurements/competitor-share").CompetitorScoreRow["quality"];
};

export type CompetitorMarketDataState =
  | "quality_unknown"
  | "no_completed_checks"
  | "completed_unranked"
  | "filter_excludes_all"
  | "no_volume_data"
  | "ranked";

// Raw, filter-independent market data. The client recomputes shares and head-to-head
// rows from these observations for any active position-bucket + tag filter.
export type CompetitorMarketData = {
  allColumns: CompetitorColumn[];
  competitorCount: number;
  device: "desktop" | "mobile";
  engine: "google";
  key: string;
  languageLabel: string;
  location: string;
  locationId: string;
  locationKind: "country" | "region" | "city";
  observations: CompetitorObservation[];
  tags: string[];
  trackedKeywordCount: number;
};

export type CompetitorMarketOption = {
  canonicalKey: string;
  checkedKeywordCount: number;
  cityName: string | null;
  countryCode: string;
  device: "desktop" | "mobile";
  engine: "google";
  key: string;
  keywordCount: number;
  languageLabel: string;
  location: string;
  locationId: string;
  locationKind: "country" | "region" | "city";
  regionName: string | null;
  hl: string;
};

export type CompetitorMarket = CompetitorMarketData & {
  quality: Omit<
    ReturnType<typeof import("@/lib/rank-measurements/competitor-share").competitorShareOfVoice>,
    "scores" | "counts" | "shares" | "total"
  >;
  checkedKeywordCount: number;
  columns: CompetitorColumn[];
  dataState: CompetitorMarketDataState;
  hasRankData: boolean;
  rows: HeadToHeadRow[];
  shares: CompetitorShare[];
  sharedKeywordCount: number;
  summary?: CompetitorMarketSummary;
};

export type SuggestedCompetitor = {
  domain: string;
  initials: string;
  overlap: number;
};

export type CompetitorDiscoveryEvidenceItem = {
  bestPosition: number;
  domain: string;
  kind: "competitor" | "platform" | "other";
  nonBrandSeenOn: number;
  of: number;
  seenOn: number;
};

export type CompetitorsViewModel = {
  discoveredCompetitors?: {
    fetchedAt: string;
    languageCode?: string;
    locationCode?: number;
    rows: import("@/lib/providers/types").OrganicCompetitorRow[];
  } | null;
  managedCompetitors: ManagedCompetitor[];
  market: CompetitorMarket | null;
  markets: CompetitorMarketOption[];
  projectId: string;
  scope: {
    device: "desktop" | "mobile";
    engine: "google";
    locationId: string;
  } | null;
  suggestionEvidence?: CompetitorDiscoveryEvidenceItem[];
  suggestions: SuggestedCompetitor[];
};
