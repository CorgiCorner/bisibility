import { REPORT_READ_TRANSACTION } from "@/lib/rank-reports/read-transaction";
import "server-only";
import type { Actor } from "@/lib/auth/authorize";
import {
  buildCompetitorMarket,
  emptyCompetitorFilter,
} from "@/lib/competitors/competitor-market-model";
import type { CompetitorScope } from "@/lib/competitors/scope-model";
import { resolveCompetitorMarket } from "@/lib/competitors/scope-model";
import { competitorAppliesToMarket } from "@/lib/competitors/serp-comparison";
import { normalizeCompetitorDomain } from "@/lib/competitors/types";
import { prisma } from "@/lib/db/prisma";
import { trackedProjectDomain } from "@/lib/schemas/project";
import { requireReadableProject, requireReadableProjectFor } from "./_auth";
import { loadCompetitorCurrentData } from "./competitor-current-data";
import { loadCompetitorPolicies } from "./competitor-policies";
import {
  competitorSuggestions,
  managedCompetitor,
  summarizeCompetitorMarkets,
} from "./competitor-query-model";
import type { RankTrackerReportOptions } from "./rank-tracker-report-model";

async function queryCompetitors(
  scope: Awaited<ReturnType<typeof requireReadableProject>>,
  requested: CompetitorScope | null | undefined,
  includeAllMarkets: boolean,
  options?: RankTrackerReportOptions,
  preferredRival?: string | null,
) {
  return prisma.$transaction(
    async (tx) => {
      const { actor } = scope;
      const project = await tx.project.findUniqueOrThrow({
        where: { id: scope.project.id },
        select: { id: true, publicId: true, domain: true },
      });
      const ownDomain = normalizeCompetitorDomain(trackedProjectDomain(project.domain) ?? "") ?? "";
      const [competitorRows, current, dismissals] = await Promise.all([
        loadCompetitorPolicies(project.id, tx),
        loadCompetitorCurrentData(tx, actor, project, options),
        tx.competitorSuggestionDismissal.findMany({
          where: { projectId: project.id },
          select: { domain: true },
        }),
      ]);
      const dismissedDomains = new Set(
        dismissals.flatMap((row) => normalizeCompetitorDomain(row.domain) ?? []),
      );
      const managed = competitorRows.map(managedCompetitor);
      const summaries = summarizeCompetitorMarkets(
        current.candidates.map((row) => ({
          ...row,
          locationId: row.locationRef.id,
          locationRef: row.locationRef,
          rankChecks: [],
        })),
      );
      const markets = summaries.map((option) => {
        const members = competitorRows
          .filter(
            (row) =>
              competitorAppliesToMarket(row, option.locationId) &&
              (!ownDomain || normalizeCompetitorDomain(row.domain) !== ownDomain),
          )
          .map(managedCompetitor);
        const allColumns = [
          { domain: ownDomain, kind: "You" as const, label: ownDomain },
          ...members.map((member) => ({ ...member, kind: "Managed" as const })),
        ];
        const observations = current.observationsFor(allColumns, option.locationId, option.device);
        return buildCompetitorMarket(
          {
            ...option,
            allColumns,
            competitorCount: members.length,
            observations,
            tags: [...new Set(observations.flatMap((row) => row.tags))].sort(),
            trackedKeywordCount: observations.length,
          },
          emptyCompetitorFilter,
        );
      });
      const optionsWithCounts = summaries
        .map((option) => ({
          ...option,
          checkedKeywordCount:
            markets.find((market) => market.key === option.key)?.checkedKeywordCount ?? 0,
        }))
        .sort(
          (a, b) =>
            b.checkedKeywordCount - a.checkedKeywordCount ||
            b.keywordCount - a.keywordCount ||
            a.location.localeCompare(b.location) ||
            a.device.localeCompare(b.device),
        );
      const normalizedRival = preferredRival ? normalizeCompetitorDomain(preferredRival) : null;
      const defaultSelected = resolveCompetitorMarket(optionsWithCounts, requested);
      const hasRival = (key: string) =>
        markets
          .find((value) => value.key === key)
          ?.allColumns.some((col) => col.kind === "Managed" && col.domain === normalizedRival);
      const selected =
        !requested && normalizedRival && defaultSelected && !hasRival(defaultSelected.key)
          ? (optionsWithCounts.find((option) => hasRival(option.key)) ?? defaultSelected)
          : defaultSelected;
      const market = markets.find((value) => value.key === selected?.key) ?? null;
      const selectedKeywordIds = selected
        ? new Set(
            current.candidates
              .filter(
                (row) =>
                  row.locationRef.id === selected.locationId && row.device === selected.device,
              )
              .map((row) => row.id),
          )
        : null;
      const marketSuggestionRows =
        selectedKeywordIds && selectedKeywordIds.size > 0
          ? current.suggestionRows.filter((row) => selectedKeywordIds.has(row.keywordId))
          : current.suggestionRows;
      const suggestions = competitorSuggestions(
        [],
        marketSuggestionRows,
        ownDomain,
        managed,
        dismissedDomains,
      );
      return {
        allMarkets: includeAllMarkets ? markets : null,
        internalProjectId: project.id,
        managedCompetitors: managed,
        market,
        marketOptions: optionsWithCounts.map(
          ({ observations: _observations, ...option }) => option,
        ),
        ownDomain,
        projectId: project.publicId,
        scope:
          requested ??
          (selected
            ? { device: selected.device, engine: selected.engine, locationId: selected.locationId }
            : null),
        suggestions,
      };
    },
    { ...REPORT_READ_TRANSACTION },
  );
}
export async function getCompetitorsView(
  projectId: string,
  requested?: CompetitorScope | null,
  preferredRival?: string | null,
) {
  const result = await queryCompetitors(
    await requireReadableProject(projectId),
    requested,
    false,
    undefined,
    preferredRival,
  );
  return {
    discoveredCompetitors: null,
    managedCompetitors: result.managedCompetitors,
    market: result.market,
    markets: result.marketOptions,
    projectId: result.projectId,
    scope: result.scope,
    suggestions: result.suggestions,
  };
}
export async function getCompetitorsApiView(projectId: string) {
  return readCompetitorsApiView(await requireReadableProject(projectId));
}
export async function getCompetitorsApiViewFor(
  actor: Actor,
  projectId: string,
  options?: RankTrackerReportOptions,
) {
  return readCompetitorsApiView(await requireReadableProjectFor(actor, projectId), options);
}
async function readCompetitorsApiView(
  scope: Awaited<ReturnType<typeof requireReadableProject>>,
  options?: RankTrackerReportOptions,
) {
  const result = await queryCompetitors(scope, null, true, options);
  return {
    managedCompetitors: result.managedCompetitors,
    markets: result.allMarkets ?? [],
    projectId: result.projectId,
    suggestions: result.suggestions,
  };
}
