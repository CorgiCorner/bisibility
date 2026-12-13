export const SEARCH_INSIGHTS_AI_SEARCH_TYPES = ["web", "webMultimodal", "discover"] as const;
export type SearchInsightsAiSearchType = (typeof SEARCH_INSIGHTS_AI_SEARCH_TYPES)[number];

export type AiSearchSyncStatus =
  | "activation_required"
  | "failed"
  | "needs_reauth"
  | "no_new_days"
  | "not_connected"
  | "rate_limited"
  | "synced"
  | "user_paused";

export type AiSyncRange = {
  end: string;
  property: string;
  start: string;
};

export type AiPageBatchCursor = AiSyncRange & { remainingDays: number };

export type AiSearchSyncResult = {
  daysProcessed: number;
  nextBatch?: AiPageBatchCursor;
  projectId: string;
  scope?: AiSyncRange;
  searchType: SearchInsightsAiSearchType;
  status: AiSearchSyncStatus;
};

export const STOP_SURFACES_STATUSES = new Set<AiSearchSyncStatus>([
  "activation_required",
  "needs_reauth",
  "not_connected",
  "rate_limited",
  "user_paused",
]);
