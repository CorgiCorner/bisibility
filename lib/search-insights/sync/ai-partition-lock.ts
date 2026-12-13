import type { Prisma } from "@/lib/generated/prisma/client";
import type { SearchInsightsAiSearchType } from "@/lib/search-insights/constants";

// Aggregate ranges can overlap at either end. Page replacements own exactly one day.
export function lockAiPartition(
  tx: Pick<Prisma.TransactionClient, "$executeRaw">,
  scope: { projectId: string; property: string; searchType: SearchInsightsAiSearchType },
  pageDate: string | null,
) {
  const key = JSON.stringify([
    "search-insights-ai",
    scope.projectId,
    scope.property,
    scope.searchType,
    pageDate,
  ]);
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
