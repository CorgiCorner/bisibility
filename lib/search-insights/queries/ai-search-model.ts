import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
  type SearchInsightsAiSearchType,
} from "@/lib/search-insights/constants";
import { addDays, type DateWindow, diffDays } from "@/lib/search-insights/dates";

export const AI_SEARCH_PERIODS = [7, 28, 90] as const;
export type AiSearchPeriodDays = (typeof AI_SEARCH_PERIODS)[number];
export const AI_SEARCH_DEFAULT_PERIOD: AiSearchPeriodDays = 28;

export const AI_SEARCH_SIGNALS = ["low_ctr", "rising", "dropping"] as const;
export type AiSearchSignal = (typeof AI_SEARCH_SIGNALS)[number];

/** Signal thresholds. Volume floors keep a handful of clicks from reading as a trend. */
export const AI_SIGNAL_RULES = {
  droppingMinPreviousClicks: 10,
  droppingRatio: 0.5,
  lowCtrMinImpressions: 100,
  lowCtrRatio: 0.5,
  risingMinClicks: 10,
  risingRatio: 1.5,
} as const;

export type AiSearchTotals = {
  clicks: number;
  ctr: number | null;
  impressions: number;
};

export type AiSearchDay = {
  clicks: number | null;
  dateKey: string;
  impressions: number | null;
};

export type AiSearchPageRow = {
  clicks: number;
  ctr: number | null;
  impressions: number;
  page: string;
  previousClicks: number;
  clickChange?: number | null;
  shareOfWebClicks?: number | null;
  signal: AiSearchSignal | null;
};

export type AiSearchWindow = {
  current: DateWindow;
  /** Null if an equally long previous window would cross the AI history floor. */
  previous: DateWindow | null;
};

export function aiSearchPeriod(value: string | string[] | undefined): AiSearchPeriodDays {
  const raw = Number(Array.isArray(value) ? value[0] : value);
  return AI_SEARCH_PERIODS.find((days) => days === raw) ?? AI_SEARCH_DEFAULT_PERIOD;
}

export function aiSearchSurface(value: string | string[] | undefined): SearchInsightsAiSearchType {
  const raw = Array.isArray(value) ? value[0] : value;
  return SEARCH_INSIGHTS_AI_SEARCH_TYPES.find((type) => type === raw) ?? "web";
}

/**
 * The window ending on the newest covered day, clamped to the first day Google serves
 * generative AI metrics. The previous window has the same length and is empty when it would
 * start before that floor, so a comparison never mixes covered and impossible days.
 */
export function aiSearchWindow(latest: string, days: number): AiSearchWindow {
  const wantedStart = addDays(latest, -(days - 1));
  const start = wantedStart < GSC_GEN_AI_HISTORY_START ? GSC_GEN_AI_HISTORY_START : wantedStart;
  const length = diffDays(start, latest) + 1;
  const previousEnd = addDays(start, -1);
  const previousStart = addDays(previousEnd, -(length - 1));
  return {
    current: { end: latest, start },
    previous:
      previousStart < GSC_GEN_AI_HISTORY_START ? null : { end: previousEnd, start: previousStart },
  };
}

export function ctrOf(clicks: number, impressions: number) {
  return impressions > 0 ? clicks / impressions : null;
}

export function totalsOf(rows: readonly { clicks: number; impressions: number }[]): AiSearchTotals {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  return { clicks, ctr: ctrOf(clicks, impressions), impressions };
}

/**
 * The AI share of a web metric, over the days both sources cover only. Overall web results
 * already include AI Overviews and AI Mode, so the AI figure is a subset, never an addition.
 */
export function shareOfWebMetric<T extends "clicks" | "impressions">(
  aiDays: readonly (Record<T, number> & { dateKey: string })[],
  webDays: readonly (Record<T, number> & { dateKey: string })[],
  metric: T,
) {
  const web = new Map(webDays.map((day) => [day.dateKey, day[metric]]));
  let aiTotal = 0;
  let webTotal = 0;
  for (const day of aiDays) {
    const total = web.get(day.dateKey);
    if (total === undefined) continue;
    aiTotal += day[metric];
    webTotal += total;
  }
  return webTotal > 0 ? Math.min(1, aiTotal / webTotal) : null;
}

export function shareOfWebClicks(
  aiDays: readonly { clicks: number; dateKey: string }[],
  webDays: readonly { clicks: number; dateKey: string }[],
) {
  return shareOfWebMetric(aiDays, webDays, "clicks");
}

export function aiSearchPerDay(
  window: DateWindow,
  rows: readonly { clicks: number; dateKey: string; impressions: number }[],
  coveredDates?: ReadonlySet<string>,
): AiSearchDay[] {
  const byDate = new Map(rows.map((row) => [row.dateKey, row]));
  const days: AiSearchDay[] = [];
  for (let key = window.start; key <= window.end; key = addDays(key, 1)) {
    const row = byDate.get(key);
    const missingValue = coveredDates?.has(key) ? 0 : null;
    days.push({
      clicks: row?.clicks ?? missingValue,
      dateKey: key,
      impressions: row?.impressions ?? missingValue,
    });
  }
  return days;
}

export function classifyAiSignal(input: {
  clicks: number;
  impressions: number;
  previousClicks: number | null;
  siteCtr: number | null;
}): AiSearchSignal | null {
  const rules = AI_SIGNAL_RULES;
  if (
    input.previousClicks !== null &&
    input.previousClicks >= rules.droppingMinPreviousClicks &&
    input.clicks <= input.previousClicks * rules.droppingRatio
  ) {
    return "dropping";
  }
  if (
    input.previousClicks !== null &&
    input.clicks >= rules.risingMinClicks &&
    input.clicks >= Math.max(1, input.previousClicks) * rules.risingRatio
  ) {
    return "rising";
  }
  const ctr = ctrOf(input.clicks, input.impressions);
  if (
    input.siteCtr !== null &&
    ctr !== null &&
    input.impressions >= rules.lowCtrMinImpressions &&
    ctr < input.siteCtr * rules.lowCtrRatio
  ) {
    return "low_ctr";
  }
  return null;
}

export function aiSearchPageRows(
  rows: readonly { clicks: number; impressions: number; page: string; previousClicks: number }[],
  siteCtr: number | null,
  comparePeriods: boolean,
): AiSearchPageRow[] {
  return rows.map((row) => ({
    clicks: row.clicks,
    ctr: ctrOf(row.clicks, row.impressions),
    impressions: row.impressions,
    page: row.page,
    previousClicks: row.previousClicks,
    signal: classifyAiSignal({
      ...row,
      previousClicks: comparePeriods ? row.previousClicks : null,
      siteCtr,
    }),
  }));
}

export function aiSignalCounts(rows: readonly AiSearchPageRow[]) {
  const counts: Record<AiSearchSignal, number> = { dropping: 0, low_ctr: 0, rising: 0 };
  for (const row of rows) if (row.signal) counts[row.signal] += 1;
  return counts;
}

export function percentChange(current: number, previous: number) {
  return previous > 0 ? (current - previous) / previous : null;
}

export type AiSearchPageSummary = AiSearchTotals & {
  /** Days in the window with a stored AI row for this page. */
  days: number;
  shareOfWebClicks: number | null;
  recentClicks: readonly (number | null)[];
};

/** Null when the page has no stored AI row, so the drawer shows nothing rather than zeros. */
export function aiSearchPageSummary(
  aiDays: readonly { clicks: number; dateKey: string; impressions: number }[],
  webDays: readonly { clicks: number; dateKey: string }[],
  window: DateWindow,
  coveredDates: ReadonlySet<string>,
): AiSearchPageSummary | null {
  const coveredRows = aiDays.filter((day) => coveredDates.has(day.dateKey));
  if (!coveredRows.length) return null;
  const clicksByDate = new Map(coveredRows.map((day) => [day.dateKey, day.clicks]));
  const recentStart = addDays(window.end, -13);
  return {
    ...totalsOf(coveredRows),
    days: coveredRows.length,
    recentClicks: aiSearchPerDay(
      { end: window.end, start: recentStart > window.start ? recentStart : window.start },
      coveredRows,
      coveredDates,
    ).map((point) => point.clicks),
    shareOfWebClicks: shareOfWebClicks(
      [...coveredDates].map((dateKey) => ({ clicks: clicksByDate.get(dateKey) ?? 0, dateKey })),
      webDays,
    ),
  };
}
