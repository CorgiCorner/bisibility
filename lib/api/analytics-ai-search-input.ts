import {
  GSC_GEN_AI_HISTORY_START,
  SEARCH_INSIGHTS_AI_SEARCH_TYPES,
} from "@/lib/search-insights/constants";
import { diffDays } from "@/lib/search-insights/dates";
import {
  AI_SEARCH_DEFAULT_PERIOD,
  AI_SEARCH_PERIODS,
} from "@/lib/search-insights/queries/ai-search-model";
import { z } from "zod";

export const AI_SEARCH_DIMENSIONS = ["date", "page", "country", "device"] as const;
export const AI_SEARCH_API_PERIODS = AI_SEARCH_PERIODS.map(String);
export const AI_SEARCH_API_DEFAULT_PERIOD = String(AI_SEARCH_DEFAULT_PERIOD);
export const AI_SEARCH_API_DEFAULT_LIMIT = 50;
export const AI_SEARCH_API_MAX_LIMIT = 200;
export const AI_SEARCH_API_MAX_OFFSET = 10_000;
export const AI_SEARCH_API_MAX_DAYS = 366;
export const AI_SEARCH_API_PROPERTY_LENGTH = 300;

const calendarDate = z.iso
  .date()
  .refine(
    (value) => value >= GSC_GEN_AI_HISTORY_START,
    `AI Search history starts on ${GSC_GEN_AI_HISTORY_START}.`,
  );

export const aiSearchQuery = z
  .strictObject({
    property: z.string().trim().min(1).max(AI_SEARCH_API_PROPERTY_LENGTH).optional(),
    search_type: z.enum(SEARCH_INSIGHTS_AI_SEARCH_TYPES).default("web"),
    dimension: z.enum(AI_SEARCH_DIMENSIONS).default("date"),
    period: z.enum(AI_SEARCH_API_PERIODS).optional(),
    start_date: calendarDate.optional(),
    end_date: calendarDate.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(AI_SEARCH_API_MAX_LIMIT)
      .default(AI_SEARCH_API_DEFAULT_LIMIT),
    offset: z.coerce.number().int().min(0).max(AI_SEARCH_API_MAX_OFFSET).default(0),
  })
  .refine(
    ({ start_date, end_date, period }) =>
      Boolean(start_date) === Boolean(end_date) && !(start_date && period),
    "Supply a period or both start_date and end_date.",
  )
  .refine(
    ({ start_date, end_date }) => !start_date || !end_date || start_date <= end_date,
    "start_date must not be after end_date.",
  )
  .refine(({ start_date, end_date }) => {
    if (!start_date || !end_date) return true;
    try {
      return diffDays(start_date, end_date) < AI_SEARCH_API_MAX_DAYS;
    } catch {
      return false;
    }
  }, `A window may contain at most ${AI_SEARCH_API_MAX_DAYS} days.`);

export type AiSearchApiInput = z.infer<typeof aiSearchQuery>;
