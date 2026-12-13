import "server-only";

import { awaitWithSignal, withDeadline } from "@/lib/async/abort";
import { reportRequestFailure } from "@/lib/observability/request-failure";
import { ACTIVATION_REQUIRED_DETAIL } from "@/lib/operations/access-error";
import { analyticsReadDeadlineMs } from "@/lib/providers/analytics/read-deadline";
import { GSC_GEN_AI_HISTORY_START } from "@/lib/search-insights/constants";
import type { DateWindow } from "@/lib/search-insights/dates";
import {
  coversAiSearchWindow,
  readAiSearchCoverage,
  readAiSearchCoveredDates,
  readAiSearchDays,
  readAiSearchPages,
} from "@/lib/search-insights/queries/ai-search";
import { readAiSearchLiveBreakdown } from "@/lib/search-insights/queries/ai-search-live";
import {
  aiSearchPerDay,
  aiSearchWindow,
  ctrOf,
  totalsOf,
} from "@/lib/search-insights/queries/ai-search-model";
import { readSearchInsightsPropertyScope } from "@/lib/search-insights/queries/property-scope";
import {
  AI_SEARCH_API_DEFAULT_PERIOD,
  AI_SEARCH_API_MAX_OFFSET,
  type AiSearchApiInput,
  aiSearchQuery,
} from "./analytics-ai-search-input";
import type { ApiContext } from "./context";
import { ApiInputError } from "./errors";
import { errorResponse, resourceResponse } from "./responses";
import { scopedProject } from "./surface";

type Scope = Parameters<typeof readAiSearchCoverage>[0];
type Row = { key: string; clicks: number; impressions: number; ctr: number | null };
type ReadResult = {
  rows: Row[];
  totals: ReturnType<typeof totalsOf>;
  dataThrough: string | null;
  fullyCovered: boolean;
};

function isLive(dimension: AiSearchApiInput["dimension"]): dimension is "country" | "device" {
  return dimension === "country" || dimension === "device";
}

async function readStoredRows(
  scope: Scope,
  window: DateWindow,
  days: Awaited<ReturnType<typeof readAiSearchDays>>,
  covered: Awaited<ReturnType<typeof readAiSearchCoveredDates>>,
  input: AiSearchApiInput,
): Promise<Row[]> {
  if (input.dimension === "page") {
    const pages = await readAiSearchPages(
      scope,
      { current: window, previous: null },
      input.limit + 1,
      input.offset,
    );
    return pages.map(({ page, clicks, impressions }) => ({
      key: page,
      clicks,
      impressions,
      ctr: ctrOf(clicks, impressions),
    }));
  }
  return aiSearchPerDay(window, days, covered.aggregate)
    .flatMap(({ dateKey, clicks, impressions }) =>
      clicks === null || impressions === null
        ? []
        : [{ key: dateKey, clicks, impressions, ctr: ctrOf(clicks, impressions) }],
    )
    .slice(input.offset, input.offset + input.limit + 1);
}

function liveProblem(
  status: "activation_required" | "needs_reauth" | "rate_limited" | "unavailable",
  options: { headers: Headers; instance: string },
) {
  switch (status) {
    case "activation_required":
      return errorResponse("activation_required", ACTIVATION_REQUIRED_DETAIL, 403, options);
    case "needs_reauth":
      return errorResponse(
        "provider_unavailable",
        "Provider authorization must be renewed.",
        422,
        options,
      );
    case "rate_limited":
      return errorResponse(
        "rate_limited",
        "The Search Console request is rate limited.",
        429,
        options,
      );
    case "unavailable":
      return errorResponse(
        "provider_unavailable",
        "No live Search Console source is available for this property.",
        404,
        options,
      );
  }
}

async function readLive(
  ctx: ApiContext,
  input: Omit<Parameters<typeof readAiSearchLiveBreakdown>[0], "signal">,
) {
  try {
    return await withDeadline(ctx.req.signal, analyticsReadDeadlineMs(), (signal) =>
      awaitWithSignal(() => readAiSearchLiveBreakdown({ ...input, signal }), signal),
    );
  } catch (error) {
    const cancelled = ctx.req.signal.aborted;
    if (!cancelled && !(error instanceof Error && error.name === "TimeoutError")) throw error;
    if (!cancelled) reportRequestFailure(error, "api_dispatch", 504);
    return errorResponse(
      "provider_unavailable",
      cancelled ? "Provider request was cancelled." : "Provider request deadline reached.",
      cancelled ? 400 : 504,
      { headers: ctx.headers, instance: ctx.instance },
    );
  }
}

export async function getAiSearchPerformance(ctx: ApiContext, projectId: string) {
  const scoped = scopedProject(ctx, projectId);
  if (scoped) return scoped;
  const input = aiSearchQuery.parse(Object.fromEntries(ctx.url.searchParams));
  const options = { headers: ctx.headers, instance: ctx.instance };
  const id = ctx.auth.project.id;
  const { connection, selection, matchesRequested } = await readSearchInsightsPropertyScope(
    id,
    input.property,
  );
  const { property, view } = selection;
  if (!matchesRequested) {
    return errorResponse(
      "not_found",
      "Search Console property not found in this project.",
      404,
      options,
    );
  }

  if (isLive(input.dimension) && view === "archived") {
    return errorResponse(
      "provider_unavailable",
      "Live breakdowns require the active Search Console property.",
      404,
      options,
    );
  }
  if (!property) {
    return liveProblem(
      connection.status === "needs_reauth" ? "needs_reauth" : "unavailable",
      options,
    );
  }

  const scope = { projectId: id, property, searchType: input.search_type };
  const coverage = await readAiSearchCoverage(scope);
  if (!coverage.aggregateThrough) {
    return errorResponse(
      "not_found",
      "No finalized AI Search data is available for this property and search type.",
      404,
      options,
    );
  }
  const window =
    input.start_date && input.end_date
      ? { start: input.start_date, end: input.end_date }
      : aiSearchWindow(
          coverage.aggregateThrough,
          Number(input.period ?? AI_SEARCH_API_DEFAULT_PERIOD),
        ).current;
  if (window.end > coverage.aggregateThrough) {
    throw new ApiInputError(
      "end_date must be on or before the latest finalized AI Search day.",
      "bad_request",
    );
  }

  const covered = await readAiSearchCoveredDates(scope, window);
  const days = await readAiSearchDays(scope, window);
  const totals = totalsOf(days);
  const aggregateCovered = coversAiSearchWindow(covered.aggregate, window);

  if (isLive(input.dimension)) {
    const breakdown = await readLive(ctx, {
      ...scope,
      dimension: input.dimension,
      window,
    });
    if (breakdown instanceof Response) return breakdown;
    if (breakdown.status !== "ready") return liveProblem(breakdown.status, options);
    return performanceResponse(
      input,
      property,
      window,
      {
        dataThrough: window.end,
        fullyCovered: aggregateCovered,
        rows: breakdown.rows.slice(input.offset, input.offset + input.limit + 1),
        totals,
      },
      options,
    );
  }
  const page = input.dimension === "page";
  return performanceResponse(
    input,
    property,
    window,
    {
      dataThrough: page ? coverage.pagesThrough : coverage.aggregateThrough,
      fullyCovered: aggregateCovered && (!page || coversAiSearchWindow(covered.pages, window)),
      rows: await readStoredRows(scope, window, days, covered, input),
      totals,
    },
    options,
  );
}

function performanceResponse(
  input: AiSearchApiInput,
  property: string,
  window: DateWindow,
  data: ReadResult,
  options: { headers: Headers; instance: string },
) {
  const rows = data.rows.slice(0, input.limit);
  const nextOffset = input.offset + input.limit;
  return resourceResponse(
    {
      property,
      search_type: input.search_type,
      dimension: input.dimension,
      start_date: window.start,
      end_date: window.end,
      source: isLive(input.dimension) ? "live" : "stored",
      rows,
      totals: data.totals,
      coverage: {
        data_through: data.dataThrough,
        history_floor: GSC_GEN_AI_HISTORY_START,
        fully_covered: data.fullyCovered,
      },
      result: {
        next_offset:
          data.rows.length > input.limit && nextOffset <= AI_SEARCH_API_MAX_OFFSET
            ? nextOffset
            : null,
        row_cap: input.limit,
        rows_returned: rows.length,
      },
    },
    options,
  );
}
