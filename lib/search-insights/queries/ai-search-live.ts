import "server-only";

import { createHash } from "node:crypto";
import { activationRefusalOf } from "@/lib/operations/access-error";
import { assertRequestAccess, withRequestAccessScope } from "@/lib/operations/access-extension";
import { withProviderLookupCache } from "@/lib/provider-lookups/cache";
import { createGscSearchAnalyticsSession } from "@/lib/providers/analytics/gsc-search-analytics";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderRateLimitedError } from "@/lib/providers/rate-limit";
import {
  SEARCH_INSIGHTS_AI_SOURCE,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import type { DateWindow } from "@/lib/search-insights/dates";
import { readSearchInsightsConnection } from "@/lib/search-insights/sync/credentials";
import { accountSearchAnalyticsRequests } from "@/lib/search-insights/sync/request-usage";
import { numberValue } from "@/lib/search-insights/sync/rows";
import { ctrOf } from "./ai-search-model";

export const AI_SEARCH_LIVE_DIMENSIONS = ["country", "device"] as const;
export type AiSearchLiveDimension = (typeof AI_SEARCH_LIVE_DIMENSIONS)[number];

const LIVE_ROW_LIMIT = 250;
// Live breakdowns reuse a finalized-window result for six hours.
const LIVE_TTL_SECONDS = 6 * 60 * 60;

export type AiSearchLiveRow = {
  clicks: number;
  ctr: number | null;
  impressions: number;
  key: string;
};

export type AiSearchLiveBreakdown =
  | { fetchedAt: string; rows: AiSearchLiveRow[]; status: "ready" }
  | {
      status: "activation_required" | "needs_reauth" | "rate_limited" | "unavailable";
    };

function cacheKey(input: {
  dimension: AiSearchLiveDimension;
  projectId: string;
  property: string;
  searchType: SearchInsightsAiSearchType;
  window: DateWindow;
}) {
  const digest = createHash("sha256")
    .update(
      [
        input.property,
        input.searchType,
        input.dimension,
        input.window.start,
        input.window.end,
      ].join("\u0000"),
    )
    .digest("hex");
  return `gsc-ai:v1:${input.projectId}:${digest}`;
}

/**
 * Country and device breakdowns are not stored: they are read live from the provider with
 * `scope: "generativeAi"`, counted against the shared daily quota under `source = "gsc_ai"`,
 * and cached per window. Archived or switched properties have no live connection, so they
 * return an explicit unavailable state instead of reading another property's numbers.
 */
export function readAiSearchLiveBreakdown(input: {
  dimension: AiSearchLiveDimension;
  projectId: string;
  property: string;
  searchType: SearchInsightsAiSearchType;
  signal?: AbortSignal;
  window: DateWindow;
}): Promise<AiSearchLiveBreakdown> {
  return withRequestAccessScope(async () => {
    const refused = await activationRefusalOf(
      assertRequestAccess(input.projectId, { dataSource: "gsc" }),
    );
    if (refused) return { status: "activation_required" };
    const { connection, problem } = await readSearchInsightsConnection(input.projectId);
    if (problem === "needs_reauth") return { status: "needs_reauth" };
    if (!connection || connection.property !== input.property) return { status: "unavailable" };
    try {
      const result = await withProviderLookupCache({
        key: cacheKey(input),
        load: async () => {
          input.signal?.throwIfAborted();
          // Only a cache miss reaches the provider, so only a miss counts as a live read.
          await assertRequestAccess(input.projectId, { dataSource: "gsc", live: true });
          const session = accountSearchAnalyticsRequests({
            operation: "dimensional",
            projectId: input.projectId,
            property: input.property,
            session: await createGscSearchAnalyticsSession(connection.credentials, input.signal),
            source: SEARCH_INSIGHTS_AI_SOURCE,
          });
          const envelope = await session.fetchEnvelope({
            dataState: "final",
            dimensions: [input.dimension],
            endDate: input.window.end,
            rowLimit: LIVE_ROW_LIMIT,
            scope: "generativeAi",
            startDate: input.window.start,
            type: input.searchType,
          });
          return {
            fetchedAt: new Date().toISOString(),
            rows: envelope.rows.flatMap((row) => {
              const key = row.keys[0]?.trim();
              if (!key) return [];
              const clicks = numberValue(row.clicks);
              const impressions = numberValue(row.impressions);
              return [{ clicks, ctr: ctrOf(clicks, impressions), impressions, key }];
            }),
          };
        },
        ttlSeconds: LIVE_TTL_SECONDS,
      });
      if (result.status === "contended") return { status: "rate_limited" };
      return { ...result.value, status: "ready" };
    } catch (error) {
      if (error instanceof ProviderAuthError) return { status: "needs_reauth" };
      if (error instanceof ProviderRateLimitedError) return { status: "rate_limited" };
      throw error;
    }
  });
}
