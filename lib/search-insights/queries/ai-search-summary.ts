import "server-only";

import { GSC_GEN_AI_HISTORY_START } from "@/lib/search-insights/constants";
import type { DateWindow } from "@/lib/search-insights/dates";
import { readSearchInsightsConnection } from "@/lib/search-insights/sync/credentials";
import {
  coversAiSearchWindow,
  readAiSearchCoverage,
  readAiSearchCoveredDates,
  readAiSearchDays,
  readAiSearchPages,
  readWebDays,
} from "./ai-search";
import {
  type AiSearchWindow,
  aiSearchPerDay,
  aiSearchWindow,
  percentChange,
  shareOfWebClicks,
  totalsOf,
} from "./ai-search-model";
import type { AiSearchDashboardModel } from "./ai-search-summary-model";

const TOP_PAGES = 3;

async function readSummary(
  scope: { projectId: string; property: string; searchType: "web" },
  { current, previous }: AiSearchWindow,
): Promise<Exclude<AiSearchDashboardModel, { status: "noProperty" }>> {
  const span = { start: previous?.start ?? current.start, end: current.end };
  const covered = await readAiSearchCoveredDates(scope, span);
  if (!coversAiSearchWindow(covered.aggregate, current)) return { status: "importing" };
  const previousReady = previous && coversAiSearchWindow(covered.aggregate, previous);
  const pagesReady = coversAiSearchWindow(covered.pages, current);
  const [days, webDays, pages, risers] = await Promise.all([
    readAiSearchDays(scope, previousReady ? span : current),
    readWebDays(scope, current),
    pagesReady ? readAiSearchPages(scope, { current, previous: null }, TOP_PAGES) : [],
    previous && pagesReady && coversAiSearchWindow(covered.pages, previous)
      ? readAiSearchPages(scope, { current, previous }, 1, 0, "rising")
      : [],
  ]);
  const currentDays = aiSearchPerDay(current, days, covered.aggregate).map((day) => ({
    ...day,
    clicks: day.clicks ?? 0,
    impressions: day.impressions ?? 0,
  }));
  const totals = totalsOf(currentDays);
  if (totals.clicks === 0 && totals.impressions === 0) return { status: "empty" };
  const top = risers[0];
  const change = top ? percentChange(top.clicks, top.previousClicks) : null;
  return {
    status: "ready",
    summary: {
      ...totals,
      window: current,
      shareOfWebClicks: shareOfWebClicks(currentDays, webDays),
      topPages: pages
        .filter((page) => page.clicks > 0 || page.impressions > 0)
        .map(({ page, clicks }) => ({ page: page.slice(0, 400), clicks })),
    },
    previous: previousReady ? totalsOf(days.filter((day) => day.dateKey < current.start)) : null,
    rising: top && change !== null ? { page: top.page, change } : null,
  };
}

/** The caller must pass the internal ID of a project it has already authorized. */
export async function readProjectAiSearchSummary(
  projectId: string,
  period: number | DateWindow,
): Promise<AiSearchDashboardModel> {
  const { connection } = await readSearchInsightsConnection(projectId);
  if (!connection) return { status: "noProperty" };
  const scope = { projectId, property: connection.property, searchType: "web" as const };
  const { aggregateThrough } = await readAiSearchCoverage(scope);
  if (!aggregateThrough) return { status: "importing" };
  if (typeof period === "number")
    return readSummary(scope, aiSearchWindow(aggregateThrough, period));

  const start = period.start < GSC_GEN_AI_HISTORY_START ? GSC_GEN_AI_HISTORY_START : period.start;
  const end = period.end > aggregateThrough ? aggregateThrough : period.end;
  return end < start
    ? { status: "empty" }
    : readSummary(scope, { current: { start, end }, previous: null });
}
