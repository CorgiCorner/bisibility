import type { ObservationRunInput } from "@/lib/observation/types";
import type { ProviderRequestAttribution } from "@/lib/provider-usage/tag";
import type { SerpDepth } from "@/lib/serp/constants";
import type { SerpRankLocation } from "@/lib/serp/location";
import type { SerpSnapshotContinuation, SnapshotPageEvidence } from "@/lib/serp/snapshot-extension";
import type { ProviderAllocationCatalog } from "./allocation-catalog";
import type {
  AnalyticsQueryStatsInput,
  AnalyticsTopQuery,
  PageStatRow,
  QueryStatRow,
} from "./analytics-types";
import type {
  BacklinkHistoryInput,
  BacklinkHistoryResult,
  BacklinkRowMode,
  BacklinkRowsResult,
  BacklinkSummaryResult,
  BacklinkTargetInput,
  ReferringDomainsInput,
  ReferringDomainsResult,
} from "./backlink-types";
import type {
  DomainOverviewInput,
  DomainOverviewResult,
  HistoricalOverviewResult,
  HistoricalRankOverviewInput,
  OrganicCompetitorsInput,
  OrganicCompetitorsResult,
  RelevantPagesInput,
  RelevantPagesResult,
} from "./domain-overview-types";

export type {
  BacklinkFlag,
  BacklinkHistoryInput,
  BacklinkHistoryResult,
  BacklinkRow,
  BacklinkRowMode,
  BacklinkRowsResult,
  BacklinkSummary,
  BacklinkSummaryResult,
  BacklinkTargetInput,
  BacklinkTargetScope,
  ReferringDomainRow,
  ReferringDomainsInput,
  ReferringDomainsResult,
} from "./backlink-types";

import type { ProviderUsageObserver } from "./usage";

export type {
  AnalyticsMetricRange,
  AnalyticsQueryStatsInput,
  AnalyticsTopQuery,
  PageStatRow,
  QueryStatRow,
} from "./analytics-types";
export type {
  DomainOverviewInput,
  DomainOverviewResult,
  DomainRankMetrics,
  HistoricalOverviewResult,
  HistoricalOverviewRow,
  HistoricalRankOverviewInput,
  OrganicCompetitorRow,
  OrganicCompetitorsInput,
  OrganicCompetitorsResult,
  RelevantPageRow,
  RelevantPagesInput,
  RelevantPagesResult,
} from "./domain-overview-types";

export type ProviderCredentials = {
  captureResponse?: (status: number, body: unknown, url?: string) => Promise<void>;
  usageObserver?: ProviderUsageObserver;
  accountEmail?: string;
  login?: string;
  password?: string;
  apiKey?: string;
  endpoint?: string;
  tokenCacheIdentity?: { connectionId: string; credentialVersion: string };
  onRefreshToken?: (refreshToken: string) => Promise<void>;
};

export type ProviderCredentialRequirement = "apiKey" | "endpoint" | "login" | "password";
export type ProviderStatus = "connected" | "needs_reauth" | "ready" | "planned" | "optional";
export type ProviderKind = "serp" | "analytics" | "enrichment" | "model";
export type SerpDevice = "desktop" | "mobile";

export type ProviderTestResult = {
  ok: boolean;
  message: string;
  balance?: number;
  availabilityTotal?: number;
};

export type SerpRankInput = {
  /** Explicitly quoted SerpApi follow-up; normal checks never spend this extra search. */
  fetchAiOverview?: boolean;
  /** Optional top-level copy for inspection; native responses are always retained in raw. */
  captureProviderResponse?: boolean;
  /** Inspect returned SERP rows even when the tracked domain rank is not established. */
  allowIncompleteResults?: boolean;
  attribution?: ProviderRequestAttribution;
  keyword: string;
  completedCheckCount?: number;
  location: SerpRankLocation;
  device: SerpDevice;
  domain: string;
  depth?: SerpDepth;
  stopOnMatch?: boolean;
  /** False omits `resolve_poisoned_results`. Absent keeps the project default of on. */
  restoreAlteredSerpResults?: boolean;
  tag?: string;
  credentials?: ProviderCredentials;
};

export type SerpOrganicResult = {
  rank: number;
  url: string;
  title: string | null;
  domain: string | null;
};

export type SerpRawPayload = {
  /** Native response retained with the check, after access credentials are removed. */
  provider_response?: unknown;
  snapshotPageEvidence?: SnapshotPageEvidence;
  snapshotContinuation?: SerpSnapshotContinuation;
  normalization?: {
    anomalies: Array<{ code: string; index: number }>;
    outcome: "match" | "no_match";
    version: "v2";
  };
  organic_results: SerpOrganicResult[];
  serp_features?: string[];
};

export type SerpRankResult = {
  providerResponse?: unknown;
  billingUnits?: number | null;
  position: number | null;
  rankingUrl: string | null;
  costCents: number;
  checkedAt: Date;
  raw?: SerpRawPayload | null;
  /** Durable observation rows extracted at ingest (PR0); absent when the adapter captured none. */
  observation?: ObservationRunInput | null;
};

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
  rows: RankedKeywordRow[];
  totalCount: number | null;
  costCents: number;
};

export type KeywordMetrics = {
  searchVolume: number | null;
  cpcCents: number | null;
  competition: number | null;
  difficulty: number | null;
  intent: "informational" | "commercial" | "transactional" | "navigational" | "unknown" | null;
  monthlyTrend: { month: number; searchVolume: number | null; year: number }[];
};

export type ResearchKeywordRow = { keyword: string } & KeywordMetrics;
export type ResearchPage = { costCents: number; rows: ResearchKeywordRow[] };

export type KeywordResearchInput = {
  attribution?: ProviderRequestAttribution;
  includeClickstream: boolean;
  limit: number;
  location: SerpRankLocation;
  seed: string;
  tag?: string;
};

export type SerpProvider = {
  payment?: import("@/lib/action-payment/provider-descriptor").ProviderPaymentDescriptor;
  paymentFor?(
    feature: string,
  ): import("@/lib/action-payment/provider-descriptor").ProviderPaymentDescriptor | null;
  id: string;
  label: string;
  testConnection(creds: ProviderCredentials): Promise<ProviderTestResult>;
  fetchRank(input: SerpRankInput): Promise<SerpRankResult>;
  fetchRankedKeywords?(
    credentials: ProviderCredentials,
    input: {
      attribution?: ProviderRequestAttribution;
      domain: string;
      languageCode?: string;
      limit: number;
      location: SerpRankLocation;
      locationCode?: number;
      offset: number;
      tag?: string;
    },
  ): Promise<RankedKeywordsPage>;
  fetchRelatedKeywords?(
    credentials: ProviderCredentials,
    input: KeywordResearchInput,
  ): Promise<ResearchPage>;
  fetchKeywordSuggestions?(
    credentials: ProviderCredentials,
    input: KeywordResearchInput,
  ): Promise<ResearchPage>;
  fetchKeywordIdeas?(
    credentials: ProviderCredentials,
    input: KeywordResearchInput,
  ): Promise<ResearchPage>;
  fetchKeywordMetrics?(
    credentials: ProviderCredentials,
    input: {
      attribution?: ProviderRequestAttribution;
      includeClickstream: boolean;
      keywords: string[];
      location: SerpRankLocation;
      tag?: string;
    },
  ): Promise<ResearchPage>;
  fetchBacklinksSummary?(
    credentials: ProviderCredentials,
    input: BacklinkTargetInput,
  ): Promise<BacklinkSummaryResult>;
  fetchBacklinksHistory?(
    credentials: ProviderCredentials,
    input: BacklinkHistoryInput,
  ): Promise<BacklinkHistoryResult>;
  fetchBacklinksRows?(
    credentials: ProviderCredentials,
    input: BacklinkTargetInput & {
      limit: number;
      mode: BacklinkRowMode;
      offset: number;
    },
  ): Promise<BacklinkRowsResult>;
  fetchReferringDomains?(
    credentials: ProviderCredentials,
    input: ReferringDomainsInput,
  ): Promise<ReferringDomainsResult>;
  fetchDomainRankOverview?(
    credentials: ProviderCredentials,
    input: DomainOverviewInput,
  ): Promise<DomainOverviewResult>;
  fetchHistoricalRankOverview?(
    credentials: ProviderCredentials,
    input: HistoricalRankOverviewInput,
  ): Promise<HistoricalOverviewResult>;
  fetchRelevantPages?(
    credentials: ProviderCredentials,
    input: RelevantPagesInput,
  ): Promise<RelevantPagesResult>;
  fetchOrganicCompetitors?(
    credentials: ProviderCredentials,
    input: OrganicCompetitorsInput,
  ): Promise<OrganicCompetitorsResult>;
};

export type AnalyticsProvider = {
  id: string;
  label: string;
  testConnection(creds: ProviderCredentials): Promise<ProviderTestResult>;
  fetchTopQueries?(
    credentials: ProviderCredentials,
    input: { limit: number },
  ): Promise<AnalyticsTopQuery[]>;
  fetchQueryStats?(
    credentials: ProviderCredentials,
    input: AnalyticsQueryStatsInput,
  ): Promise<QueryStatRow[]>;
  fetchPageStats?(
    credentials: ProviderCredentials,
    input: { startDate: string; endDate: string; limit?: number },
  ): Promise<PageStatRow[]>;
};

type ProviderCatalogItemBase = {
  id: string;
  label: string;
  kind: ProviderKind;
  defaultStatus: ProviderStatus;
  requiredCredentials?: readonly ProviderCredentialRequirement[];
  /** Provider-specific names for credential fields, used in requirement messages. */
  credentialLabels?: Partial<Record<ProviderCredentialRequirement, string>>;
  /** When true, a missing login credential defaults to the project's tracked domain. */
  loginDefaultsToProjectDomain?: boolean;
  logoDomain?: string;
  /** What the provider bills in when it counts its own units instead of money. */
  billingUnit?: ProviderBillingUnit;
  accountUrl?: string;
  billingNotice?: "Billed by your provider";
};

/** Provider-defined billed quantities; one request can bill zero or many of them. */
export type ProviderBillingUnit = "searches" | "apiUnits";

export type ProviderCatalogItem = ProviderCatalogItemBase;
export type ProviderCatalogEntry = ProviderCatalogItemBase & {
  allocation: ProviderAllocationCatalog;
};
