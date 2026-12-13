import type { DateWindow } from "@/lib/search-insights/dates";

export type GoogleAiSearchMetrics = { clicks: number; impressions: number };

export type AiVisibilitySearchConsoleContext =
  | { status: "not_connected" }
  | { propertyLabel?: string; status: "waiting"; window?: DateWindow }
  | (GoogleAiSearchMetrics & {
      ctr: number | null;
      propertyLabel: string;
      shareOfWebClicks: number | null;
      status: "ready";
      window: DateWindow;
    });
