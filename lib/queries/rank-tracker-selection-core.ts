import "server-only";

export { selectRankTrackerReportKeywords } from "./rank-tracker-report-selection";

import { prisma } from "@/lib/db/prisma";
import {
  assertKeywordExportMembershipLimit,
  keywordExportMembershipProbeLimit,
} from "@/lib/keywords/keyword-export-limit";
import type { RankTrackerQueryState } from "@/lib/keywords/rank-tracker-query-types";
import { z } from "zod";
import { loadKeywordRowsByInternalIds } from "./keyword-row-loader";
import type { KeywordRow } from "./keyword-row-types";
import { exactRankTrackerRows, filterExactRankTrackerRows } from "./rank-tracker-list-exact";
import { buildRankTrackerListSql } from "./rank-tracker-list-sql";
import { loadTrackedResearch } from "./tracked-research";

export type RankTrackerSelectionProject = { domain: string | null; id: string };
type ExportSelectionOptions = { membershipLimit?: number | null };
const facetValue = z.object({ count: z.coerce.number().int().nonnegative(), label: z.string() });
const rawSelectionSchema = z.object({
  facets: z.object({
    intents: z.array(facetValue),
    positions: z.array(
      facetValue.extend({
        id: z.enum(["top3", "4-10", "top10", "11-20", "21-50", "11-50", "51-100"]),
      }),
    ),
    tags: z.array(facetValue),
    topics: z.array(facetValue),
  }),
  keywordIds: z.array(z.string()),
  locations: z.array(
    z.object({
      count: z.coerce.number().int().nonnegative(),
      displayName: z.string(),
      id: z.string(),
      kind: z.enum(["country", "region", "city"]),
    }),
  ),
  matchedTargetCount: z.coerce.number().int().nonnegative(),
  nextCandidateCursor: z
    .object({ createdAt: z.coerce.date(), id: z.string() })
    .nullable()
    .optional(),
  totalCount: z.coerce.number().int().nonnegative(),
});
const flatExactSortFields = new Set([
  "volume",
  "difficulty",
  "clicks",
  "impressions",
  "ctr",
  "change",
  "sparkline",
  "researchVolume",
  "researchDifficulty",
  "researchCpc",
  "researchIntent",
  "researchSource",
  "researchAt",
]);

export function requiresExactRows(query: RankTrackerQueryState) {
  if (query.filters.measurementResult && query.filters.measurementResult !== "any")
    throw new Error("Measurement result filtering requires the rank report.");
  return Boolean(
    query.filters.change !== "any" ||
      (query.filters.schedule && query.filters.schedule !== "any") ||
      query.filters.urlChanged ||
      query.filters.wrongUrl ||
      query.filters.serp.length ||
      query.search ||
      query.filters.volMin > 0 ||
      query.filters.volMax < 50,
  );
}

function requiresExactFlatRows(query: RankTrackerQueryState) {
  return requiresExactRows(query) || flatExactSortFields.has(query.sort.field);
}

/** The SQL predicate already kept only shown overviews; the in-memory pass must not drop them. */
function markShownOverviews(rows: KeywordRow[], query: RankTrackerQueryState) {
  if (!query.filters.aiOverviewShown) return rows;
  return rows.map((row) => ({ ...row, aiOverviewShown: true }));
}

async function withResearch(projectId: string, rows: KeywordRow[], query: RankTrackerQueryState) {
  if (!query.sort.field.startsWith("research")) return rows;
  const asOf = query.reportScope?.asOf ? new Date(query.reportScope.asOf) : new Date();
  const values = await loadTrackedResearch(prisma, projectId, rows, asOf);
  return rows.map((row) => ({ ...row, research: values.get(row.id) ?? null }));
}

async function rawSelection(
  projectId: string,
  query: RankTrackerQueryState,
  options: Parameters<typeof buildRankTrackerListSql>[2],
) {
  const rows = await prisma.$queryRaw<unknown[]>(
    buildRankTrackerListSql(projectId, query, options),
  );
  return rawSelectionSchema.parse(rows[0]);
}

function resolvedQuery(query: RankTrackerQueryState, raw: z.infer<typeof rawSelectionSchema>) {
  const known = query.lens.locationId
    ? raw.locations.some((location) => location.id === query.lens.locationId)
    : true;
  return known ? query : { ...query, lens: { ...query.lens, locationId: null } };
}

export async function selectRankTrackerKeywordsForProject(
  project: RankTrackerSelectionProject,
  query: RankTrackerQueryState,
) {
  const exact = requiresExactFlatRows(query);
  const raw = await rawSelection(project.id, query, { candidatesOnly: exact });
  const effectiveQuery = resolvedQuery(query, raw);
  const exactRows = exact
    ? exactRankTrackerRows(
        markShownOverviews(
          await withResearch(
            project.id,
            await loadKeywordRowsByInternalIds(project, raw.keywordIds),
            effectiveQuery,
          ),
          effectiveQuery,
        ),
        effectiveQuery,
      )
    : null;
  return { exactRows, project, raw, resolvedQuery: effectiveQuery };
}

async function exactExportIds(
  project: RankTrackerSelectionProject,
  query: RankTrackerQueryState,
  membershipLimit: number | null,
) {
  const chunkSize = 250;
  const matches: KeywordRow[] = [];
  const seenCandidateIds = new Set<string>();
  let candidateCursor: { createdAt: Date; id: string } | undefined;
  for (;;) {
    const raw = await rawSelection(project.id, query, {
      candidateCursor,
      candidateScan: true,
      candidatesOnly: true,
      selectionLimit: chunkSize,
      strictLocation: true,
    });
    const candidateIds = raw.keywordIds.filter((id) => {
      if (seenCandidateIds.has(id)) return false;
      seenCandidateIds.add(id);
      return true;
    });
    const rows = markShownOverviews(
      await withResearch(
        project.id,
        await loadKeywordRowsByInternalIds(project, candidateIds),
        query,
      ),
      query,
    );
    for (const row of filterExactRankTrackerRows(rows, query)) {
      matches.push(row);
      if (membershipLimit !== null) assertKeywordExportMembershipLimit(matches.length);
    }
    if (raw.keywordIds.length < chunkSize || !raw.nextCandidateCursor) break;
    candidateCursor = raw.nextCandidateCursor;
  }
  return exactRankTrackerRows(matches, query).map((row) => row.id);
}

export async function resolveRankTrackerExportKeywordIdsForProject(
  project: RankTrackerSelectionProject,
  query: RankTrackerQueryState,
  options?: ExportSelectionOptions,
) {
  const membershipLimit =
    options?.membershipLimit === undefined
      ? keywordExportMembershipProbeLimit()
      : options.membershipLimit;
  if (requiresExactFlatRows(query)) return exactExportIds(project, query, membershipLimit);
  const raw = await rawSelection(project.id, query, {
    publicIds: true,
    // Mutation and export selections must never widen a stale market lens to the whole project.
    strictLocation: true,
    ...(membershipLimit === null ? { unpaginated: true } : { selectionLimit: membershipLimit }),
  });
  if (membershipLimit !== null) assertKeywordExportMembershipLimit(raw.keywordIds.length);
  return raw.keywordIds;
}
