import { validateReturnTo } from "@/lib/auth/return-to";
import { isPublicIdOfType } from "@/lib/db/public-id";
import type { MarketGridGroupRow } from "@/lib/keywords/market-grid-model";
import type { NextSearchParams, RankTrackerQueryState } from "@/lib/keywords/rank-tracker-query";
import type {
  RankTrackerGroupedListResult,
  RankTrackerListResult,
} from "@/lib/keywords/rank-tracker-query-types";
import {
  rankTrackerScope,
  resolveRankTrackerReportTime,
} from "@/lib/keywords/rank-tracker-report-scope";
import { keywordViewLegacyScope } from "@/lib/keywords/saved-view-v2-model";
import { loadRankTrackerAiOverviewList } from "@/lib/queries/rank-tracker-ai-overview-list";
import type { RankTrackerAiOverviewPresentation } from "@/lib/queries/rank-tracker-ai-overview-model";
import { getRankTrackerGroupedList } from "@/lib/queries/rank-tracker-grouped-list";
import { getRankTrackerKeywordList } from "@/lib/queries/rank-tracker-list";
import { loadRankTrackerLocalList } from "@/lib/queries/rank-tracker-local-list";
import type { RankTrackerLocalPresentation } from "@/lib/queries/rank-tracker-local-model";
import { loadRankTrackerPersonalContext } from "@/lib/queries/rank-tracker-personal-context";
import type { RankTrackerReportOptions } from "@/lib/queries/rank-tracker-report-model";
import { createSessionRankTrackerReportOptions } from "@/lib/queries/rank-tracker-session-report";
import { appPath } from "@/lib/routing/app-path";
import { projectRunRankCheckPath, projectRunsPath } from "@/lib/routing/project-runs-path";

export function rankTrackerParamValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function resolveRankTrackerReturnHref(
  projectRef: string,
  rawReturnTo: string | null | undefined,
): string | null {
  if (rawReturnTo === "getting-started") {
    return appPath(projectRef, "getting-started");
  }
  const safe = validateReturnTo(rawReturnTo);
  if (!safe) return null;
  const projectBase = appPath(projectRef);
  if (safe === projectBase || safe.startsWith(`${projectBase}/`)) {
    return safe;
  }
  return null;
}

export function rankTrackerUrlSearchParams(params: Record<string, string | string[] | undefined>) {
  const result = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    for (const value of Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]) {
      result.append(key, value);
    }
  }
  return result;
}

export function rankTrackerLegacyRunsDestination(
  projectRef: string,
  params: Record<string, string | string[] | undefined>,
): string {
  const runId = rankTrackerParamValue(params.run);
  if (runId && isPublicIdOfType(runId, "rcr")) {
    return projectRunRankCheckPath(projectRef, runId);
  }
  return projectRunsPath(projectRef, {
    source: "rank_checks",
    view: rankTrackerParamValue(params.segment) === "planned" ? "planned" : undefined,
  });
}

export type RankTrackerPageList =
  | (RankTrackerListResult & {
      mode: "flat-server";
      query: RankTrackerQueryState;
      local?: RankTrackerLocalPresentation;
      aiOverview?: RankTrackerAiOverviewPresentation;
    })
  | (RankTrackerGroupedListResult & {
      groups: MarketGridGroupRow[];
      mode: "grouped-server";
      query: RankTrackerQueryState;
      local?: RankTrackerLocalPresentation;
      aiOverview?: RankTrackerAiOverviewPresentation;
    });

export async function resolveRankTrackerPageQuery(projectRef: string, params: NextSearchParams) {
  const context = await loadRankTrackerPersonalContext(projectRef, params);
  const activeView =
    context.activeView?.config.surface === "keywords"
      ? {
          ...context.activeView,
          surface: "keywords" as const,
          config: keywordViewLegacyScope(context.activeView.config),
        }
      : null;
  return {
    activeView,
    query: context.state,
    status: context.status,
    explicitGrouping: context.explicitGrouping,
    activeMarketCount: context.activeMarketCount,
    malformedDevice: false,
    staleView: context.status === "unavailable_view",
    personalPreferences: {
      privateCreation: context.privateCreation,
      views: context.views,
      preference: {
        ...context.preference,
        defaultTarget:
          context.notice === "unavailable_default" ? null : context.preference.defaultTarget,
        notice: context.notice ?? context.preference.notice,
      },
      presentation: context.presentation,
      scopeKey: context.scopeKey,
    },
  };
}

export async function loadRankTrackerPageList(
  projectRef: string,
  query: RankTrackerQueryState,
  activeMarketCount: number,
  options: { explicitGrouping?: boolean; report?: RankTrackerReportOptions } = {},
): Promise<RankTrackerPageList> {
  const effectiveQuery = {
    ...query,
    grouped:
      query.lens.locationId === null &&
      (options.explicitGrouping ? query.grouped : activeMarketCount > 1),
  };
  const time = resolveRankTrackerReportTime(rankTrackerScope(effectiveQuery));
  const report =
    options.report ?? (await createSessionRankTrackerReportOptions(time.asOf, time.comparisonDays));
  if (rankTrackerScope(effectiveQuery).view === "local")
    return loadRankTrackerLocalList(projectRef, effectiveQuery, report);
  if (rankTrackerScope(effectiveQuery).view === "ai_overviews")
    return loadRankTrackerAiOverviewList(projectRef, effectiveQuery, report);
  if (effectiveQuery.grouped) {
    const result = await getRankTrackerGroupedList({ projectRef, query: effectiveQuery }, report);
    return {
      ...result,
      mode: "grouped-server",
      query: { ...effectiveQuery, lens: result.resolvedLens },
    };
  }
  const flat = await getRankTrackerKeywordList({ projectRef, query: effectiveQuery }, report);
  return {
    ...flat,
    mode: "flat-server",
    query: { ...effectiveQuery, lens: flat.resolvedLens },
  };
}
