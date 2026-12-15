import type { DataTableSizeInput } from "@/components/ui/data-table/data-table-sizing";
import type { GooglePropertyFailure } from "@/lib/integrations/google-property-failure";
import type { GoogleOAuthSetup } from "@/lib/integrations/types";
import { hasGscCreatorProfilePrefix } from "@/lib/providers/analytics/gsc-property";
import { FIRST_VIEW_ROWS } from "@/lib/search-insights/constants";
import {
  type FinalizedWindow,
  organicSessionsImportCoversWindow,
} from "@/lib/search-insights/dates";
import {
  SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS,
  type SearchInsightsSkeletonColumnSpec,
} from "./search-insights-table-columns";

export const INDEXING_GROUP_TILES_GRID_CLASS = "grid gap-3 sm:grid-cols-2 lg:grid-cols-4";

export type SkeletonTableColumnMetaSpec = DataTableSizeInput & {
  align?: "start" | "end";
  size: number;
};

export const INDEXING_SITEMAPS_COLUMN_SPECS = [
  { flex: 1, id: "path", size: 140 },
  { id: "type", size: 100 },
  { align: "end", id: "total", size: 96 },
  { id: "checks", size: 168 },
  { id: "downloaded", size: 156 },
  { id: "status", size: 132 },
] as const satisfies readonly SkeletonTableColumnMetaSpec[];

export const INDEXING_REASONS_COLUMN_SPECS = [
  { flex: 1, id: "reason", size: 220 },
  { id: "urls", size: 96 },
  { id: "change", size: 160 },
  { id: "open", size: 140 },
] as const satisfies readonly SkeletonTableColumnMetaSpec[];

export function aiSearchKpiGridClassName(hasShare: boolean): string {
  return hasShare
    ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    : "grid grid-cols-1 gap-3 sm:grid-cols-3";
}

export function aiSearchPagesColumnSpecs(
  showWebShare: boolean,
): readonly SkeletonTableColumnMetaSpec[] {
  return [
    { flex: 1, id: "page", minSize: 160, size: 180 },
    { align: "end", id: "clicks", size: 85 },
    { align: "end", id: "impressions", size: 150 },
    { align: "end", id: "ctr", size: 85 },
    ...(showWebShare ? [{ align: "end" as const, id: "webShare", size: 180 }] : []),
    { align: "end", id: "change", size: 170 },
    { id: "signal", size: 130 },
  ];
}

export type SearchInsightsPagesSkeletonVariant = "search" | "traffic" | "traffic-key-events";

export type SearchInsightsGa4OauthSkeletonScope = {
  error?: string | null;
  provider?: string | null;
  setup?: {
    error?: string | null;
    failure?: GooglePropertyFailure | null;
    failureClass?: GoogleOAuthSetup["failureClass"];
    properties?: readonly unknown[];
    provider?: string | null;
    requiresReauth?: boolean | null;
  } | null;
};

export type SearchInsightsGa4CardSkeletonSpec =
  | { kind: "none" }
  | { kind: "connect" }
  | { error: string; kind: "oauth-error" }
  | { failure?: GooglePropertyFailure | null; kind: "oauth-reauth" }
  | {
      error?: string | null;
      failure?: GooglePropertyFailure | null;
      failureClass?: GoogleOAuthSetup["failureClass"];
      hasError: boolean;
      kind: "oauth-manual";
    }
  | { hasError: boolean; kind: "oauth-select" };

export type OrganicSessionsSkeletonScope = {
  importState: {
    cursorDate: string | null;
    earliestTargetDate: string | null;
    finalizedThroughDate: string | null;
    state: string;
  } | null;
  keyEventsConfigured: boolean | null;
  property?: unknown;
  status: string;
};

export function searchInsightsPagesSkeletonSpecs(
  variant: SearchInsightsPagesSkeletonVariant = "search",
): readonly SearchInsightsSkeletonColumnSpec[] {
  const c = SEARCH_INSIGHTS_DATA_TABLE_COLUMN_SPECS;
  if (variant === "traffic-key-events") {
    return [c.text, c.clicks, c.sessions, c.engagement, c.keyEvents, c.actions];
  }
  if (variant === "traffic") {
    return [c.text, c.clicks, c.sessions, c.engagement, c.position, c.actions];
  }
  return [c.text, c.clicks, c.impressions, c.ctr, c.position, c.actions];
}

export function searchInsightsPagesSkeletonVariant(
  lens: string | null | undefined,
  organicSessions?: OrganicSessionsSkeletonScope | null,
  window?: FinalizedWindow | null,
  periodId?: string | null,
): SearchInsightsPagesSkeletonVariant {
  if (
    organicSessions?.status !== "connected" ||
    !organicSessions.property ||
    !window ||
    !organicSessionsImportCoversWindow(organicSessions.importState, window, periodId !== "1")
  ) {
    return "search";
  }
  const activeLens =
    lens === "search" || lens === "traffic"
      ? lens
      : organicSessions.keyEventsConfigured === true
        ? "traffic"
        : "search";
  if (activeLens !== "traffic") return "search";
  return organicSessions.keyEventsConfigured === true ? "traffic-key-events" : "traffic";
}

export function searchInsightsKpiGridClassName(cardCount: number): string {
  return cardCount > 4
    ? "grid grid-cols-2 gap-2.5 md:grid-cols-3"
    : "grid grid-cols-2 gap-2.5 lg:grid-cols-4";
}

export function searchInsightsGa4CardSkeleton(input: {
  ga4Oauth?: SearchInsightsGa4OauthSkeletonScope | null;
  hasConversions: boolean;
  organicSessionsStatus?: string | null;
}): SearchInsightsGa4CardSkeletonSpec {
  // Mirror SearchInsightsSections, SearchInsightsGa4OauthCard, and SearchInsightsGa4PropertyPicker.
  if (input.ga4Oauth?.provider === "ga4" && (input.ga4Oauth.setup || input.ga4Oauth.error)) {
    const { setup } = input.ga4Oauth;
    if (setup?.provider === "ga4") {
      if (setup.requiresReauth) {
        return { failure: setup.failure ?? null, kind: "oauth-reauth" };
      }
      if ((setup.properties?.length ?? 0) === 0) {
        return {
          error: setup.error ?? null,
          failure: setup.failure ?? null,
          failureClass: setup.failureClass,
          hasError: Boolean(setup.error),
          kind: "oauth-manual",
        };
      }
      return { hasError: Boolean(setup.error), kind: "oauth-select" };
    }
    if (input.ga4Oauth.error) {
      return { error: input.ga4Oauth.error, kind: "oauth-error" };
    }
    return { kind: "none" };
  }
  return input.hasConversions && input.organicSessionsStatus === "not_connected"
    ? { kind: "connect" }
    : { kind: "none" };
}

export function searchInsightsBodySkeletonLayout(input: {
  currentClicks?: number | null;
  firstViewReady?: boolean;
  ga4Oauth?: SearchInsightsGa4OauthSkeletonScope | null;
  lens?: string | null;
  organicSessions?: OrganicSessionsSkeletonScope | null;
  periodId?: string | null;
  property?: string | null;
  queryCount?: number | null;
  window?: FinalizedWindow | null;
}): {
  ga4Card: SearchInsightsGa4CardSkeletonSpec;
  kpiCount: 4 | 5 | 6;
  pagesEmptyReason: "noTraffic" | "waitingForDays";
  pagesRows: number;
  pagesVariant: SearchInsightsPagesSkeletonVariant;
  queryEmptyReason: "noTraffic" | "waitingForDays";
  queryRows: number;
  showConversionsCard: boolean;
  showHiddenSessionsNote: boolean;
  showPagesLens: boolean;
} {
  const hasConversions = Boolean(
    input.property && input.window && !hasGscCreatorProfilePrefix(input.property),
  );
  const sessionsReadable = Boolean(
    input.organicSessions?.status === "connected" &&
      input.organicSessions.property &&
      input.window &&
      organicSessionsImportCoversWindow(
        input.organicSessions.importState,
        input.window,
        input.periodId !== "1",
      ),
  );
  const showHiddenSessionsNote = sessionsReadable && input.currentClicks === 0;
  const hasSessions = Boolean(
    input.property &&
      input.window &&
      input.organicSessions &&
      input.organicSessions.status !== "not_connected" &&
      !showHiddenSessionsNote,
  );
  const ga4Card = searchInsightsGa4CardSkeleton({
    ga4Oauth: input.ga4Oauth,
    hasConversions,
    organicSessionsStatus: input.organicSessions?.status,
  });
  const queryRows =
    input.queryCount === undefined || input.queryCount === null
      ? FIRST_VIEW_ROWS
      : Math.min(Math.max(0, Math.floor(input.queryCount)), FIRST_VIEW_ROWS);
  const emptyReason = input.firstViewReady === false ? "waitingForDays" : "noTraffic";
  return {
    ga4Card,
    kpiCount: (4 + (hasConversions ? 1 : 0) + (hasSessions ? 1 : 0)) as 4 | 5 | 6,
    pagesEmptyReason: emptyReason,
    pagesRows: queryRows === 0 && input.firstViewReady === false ? 0 : FIRST_VIEW_ROWS,
    pagesVariant: searchInsightsPagesSkeletonVariant(
      input.lens,
      input.organicSessions,
      input.window,
      input.periodId,
    ),
    queryEmptyReason: emptyReason,
    queryRows,
    showConversionsCard: hasConversions,
    showHiddenSessionsNote,
    showPagesLens: sessionsReadable,
  };
}
