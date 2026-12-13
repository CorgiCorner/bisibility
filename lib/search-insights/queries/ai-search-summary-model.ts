import type { DateWindow } from "@/lib/search-insights/dates";
import type { AiSearchTotals } from "./ai-search-model";

export type AiSearchSummary = AiSearchTotals & {
  window: DateWindow;
  shareOfWebClicks: number | null;
  topPages: { page: string; clicks: number }[];
};

export type AiSearchDashboardModel =
  | { status: "noProperty" }
  | { status: "importing" | "empty" }
  | {
      status: "ready";
      summary: AiSearchSummary;
      previous: AiSearchTotals | null;
      rising: { page: string; change: number } | null;
    };
