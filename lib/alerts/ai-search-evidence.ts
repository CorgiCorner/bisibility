import type { DateWindow } from "@/lib/search-insights/dates";
import { z } from "zod";
import {
  AI_SEARCH_DIRECTIONS,
  AI_SEARCH_METRIC_CHANGE,
  AI_SEARCH_METRICS,
  AI_SEARCH_THRESHOLD_MAX,
  type AiSearchRuleParams,
} from "./ai-search-rule-params";

export const AI_SEARCH_EVIDENCE_CONDITION = AI_SEARCH_METRIC_CHANGE;
export const AI_SEARCH_EVIDENCE_VERSION = 3;
// Bound item writes and the set of pages remembered by cooldown.
export const AI_SEARCH_ALERT_MAX_ITEMS = 5000;
// The summary is normally a few hundred bytes; catch accidental payload growth before insertion.
export const EVIDENCE_MAX_BYTES = 8192;
export const AI_SEARCH_ALERT_PREVIEW_PAGES = 8;
export const AI_SEARCH_PAGE_PREVIEW_MAX_LENGTH = 500;

export function aiSearchPagePreview(page: string) {
  if (page.length <= AI_SEARCH_PAGE_PREVIEW_MAX_LENGTH) return page;
  // Avoid splitting a Unicode code point at the display boundary.
  return `${page.slice(0, AI_SEARCH_PAGE_PREVIEW_MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/u, "")}…`;
}

const periodSchema = z.strictObject({ end: z.iso.date(), start: z.iso.date() });
const pageSchema = z.object({
  earlier: z.number().positive(),
  later: z.number().nonnegative(),
  page: z.string().min(1),
});
const summaryFields = {
  capHit: z.boolean(),
  condition: z.literal(AI_SEARCH_EVIDENCE_CONDITION),
  current: periodSchema,
  direction: z.enum(AI_SEARCH_DIRECTIONS),
  matchingItemCount: z.number().int().positive(),
  metric: z.enum(AI_SEARCH_METRICS),
  previous: periodSchema,
  storedItemCount: z.number().int().min(1).max(AI_SEARCH_ALERT_MAX_ITEMS),
  thresholdPct: z.number().int().min(1),
  version: z.literal(AI_SEARCH_EVIDENCE_VERSION),
  windowDays: z.union([z.literal(7), z.literal(28)]),
};

const summaryObject = z.strictObject(summaryFields);

export type AiSearchAlertSummary = z.infer<typeof summaryObject>;

function consistentSummary(summary: AiSearchAlertSummary) {
  return (
    summary.thresholdPct <= AI_SEARCH_THRESHOLD_MAX[summary.direction] &&
    summary.storedItemCount === Math.min(summary.matchingItemCount, AI_SEARCH_ALERT_MAX_ITEMS) &&
    summary.capHit === summary.matchingItemCount > summary.storedItemCount
  );
}

const summarySchema = summaryObject.refine(consistentSummary);
const previewSchema = z
  .strictObject({
    ...summaryFields,
    pages: z.array(pageSchema).min(1).max(AI_SEARCH_ALERT_PREVIEW_PAGES),
  })
  .refine(
    (evidence) =>
      consistentSummary(evidence) &&
      evidence.pages.length === Math.min(evidence.storedItemCount, AI_SEARCH_ALERT_PREVIEW_PAGES) &&
      (evidence.metric === "ctr" ||
        evidence.pages.every(
          ({ earlier, later }) => Number.isInteger(earlier) && Number.isInteger(later),
        )),
  );

export type AiSearchAlertEvidence = z.infer<typeof previewSchema>;
export type AiSearchAlertPage = z.infer<typeof pageSchema>;

export function aiSearchAlertSummary(
  window: { current: DateWindow; previous: DateWindow },
  { changePct, direction, metric, windowDays }: AiSearchRuleParams,
  matchingItemCount: number,
): AiSearchAlertSummary {
  const storedItemCount = Math.min(matchingItemCount, AI_SEARCH_ALERT_MAX_ITEMS);
  return {
    capHit: matchingItemCount > storedItemCount,
    condition: AI_SEARCH_EVIDENCE_CONDITION,
    current: window.current,
    direction,
    matchingItemCount,
    metric,
    previous: window.previous,
    storedItemCount,
    thresholdPct: changePct,
    version: AI_SEARCH_EVIDENCE_VERSION,
    windowDays,
  };
}

export function readAiSearchAlertEvidence(value: unknown, pages?: readonly AiSearchAlertPage[]) {
  if (pages !== undefined) {
    const summary = summarySchema.safeParse(value);
    if (!summary.success) return null;
    value = { ...summary.data, pages };
  }
  const result = previewSchema.safeParse(value);
  return result.success ? result.data : null;
}
