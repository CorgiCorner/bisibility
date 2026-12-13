"use server";

import { SEARCH_INSIGHTS_AI_SEARCH_TYPES } from "@/lib/search-insights/constants";
import { readAiSearchCoverage } from "@/lib/search-insights/queries/ai-search";
import {
  AI_SEARCH_LIVE_DIMENSIONS,
  type AiSearchLiveBreakdown,
  readAiSearchLiveBreakdown,
} from "@/lib/search-insights/queries/ai-search-live";
import { AI_SEARCH_PERIODS, aiSearchWindow } from "@/lib/search-insights/queries/ai-search-model";
import { loadSearchInsightsScope } from "@/lib/search-insights/queries/context";
import { z } from "zod";
import { parseActionInput } from "./_shared";

const breakdownSchema = z.object({
  days: z
    .number()
    .int()
    .refine((days) => AI_SEARCH_PERIODS.some((period) => period === days)),
  dimension: z.enum(AI_SEARCH_LIVE_DIMENSIONS),
  projectId: z.string().trim().min(1).max(120),
  property: z.string().trim().min(1).max(300),
  searchType: z.enum(SEARCH_INSIGHTS_AI_SEARCH_TYPES),
});

/**
 * Live country or device breakdown for the AI Search tab. The property and the window are
 * resolved on the server from the authorized scope and the stored coverage, so the client
 * names a period and a surface but never a date range or another project's property.
 */
export async function loadAiSearchBreakdown(input: unknown): Promise<AiSearchLiveBreakdown> {
  const data = parseActionInput(breakdownSchema, input);
  const scope = await loadSearchInsightsScope(data.projectId, { property: data.property });
  if (!scope.property || scope.property !== data.property || scope.view !== "active") {
    return { status: "unavailable" };
  }
  const coverage = await readAiSearchCoverage({
    projectId: scope.projectId,
    property: scope.property,
    searchType: data.searchType,
  });
  if (!coverage.aggregateThrough) return { status: "unavailable" };
  return readAiSearchLiveBreakdown({
    dimension: data.dimension,
    projectId: scope.projectId,
    property: scope.property,
    searchType: data.searchType,
    window: aiSearchWindow(coverage.aggregateThrough, data.days).current,
  });
}

export type LoadAiSearchBreakdownAction = typeof loadAiSearchBreakdown;
