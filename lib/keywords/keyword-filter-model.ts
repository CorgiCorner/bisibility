import { hasUrlMismatch } from "@/lib/alerts/url-mismatch";
import type { KeywordRow } from "@/lib/queries/keywords";

export const ALL_POSITION_BUCKET_IDS = [
  "top3",
  "4-10",
  "top10",
  "11-20",
  "21-50",
  "11-50",
  "51-100",
] as const;
export type PositionBucketId = (typeof ALL_POSITION_BUCKET_IDS)[number];
export type ChangeFilter = "any" | "up" | "down" | "new" | "lost";
export type LastCheckFilter = "any" | "completed" | "failed" | "not_checked" | "running";
export const measurementResultFilters = ["any", "not_found", "unmeasured"] as const;
export const scheduleFilters = ["any", "manual", "automatic", "paused"] as const;
export type MeasurementResultFilter = (typeof measurementResultFilters)[number];
export type ScheduleFilter = (typeof scheduleFilters)[number];

export type KeywordFilters = {
  position: PositionBucketId[];
  change: ChangeFilter;
  volMin: number;
  volMax: number;
  contains: string;
  tags: string[];
  topics: string[];
  intents: string[];
  serp: string[];
  lastCheck: LastCheckFilter;
  measurementResult: MeasurementResultFilter;
  schedule: ScheduleFilter;
  wrongUrl: boolean;
  urlChanged: boolean;
  /** Latest completed check stored an AI Overview block. */
  aiOverviewShown: boolean;
};

/**
 * Filter state is transport data. Presentation code supplies localized labels at the UI boundary.
 */
export type KeywordFilterChip = { key: string };

export const emptyKeywordFilters: KeywordFilters = {
  change: "any",
  contains: "",
  intents: [],
  lastCheck: "any",
  measurementResult: "any",
  position: [],
  schedule: "any",
  serp: [],
  tags: [],
  topics: [],
  volMax: 50,
  volMin: 0,
  wrongUrl: false,
  urlChanged: false,
  aiOverviewShown: false,
};

export const defaultKeywordFilters: KeywordFilters = {
  ...emptyKeywordFilters,
  position: ["top10"],
  tags: ["High intent"],
};

export const positionBuckets = [
  { id: "top3" },
  { id: "top10" },
  { id: "11-50" },
  { id: "51-100" },
] as const;

export const changeOptions = [
  { id: "any" },
  { id: "up" },
  { id: "down" },
  { id: "new" },
  { id: "lost" },
] as const;

export const lastCheckOptions = [
  { id: "any" },
  { id: "failed" },
  { id: "running" },
  { id: "completed" },
  { id: "not_checked" },
] as const;

export const serpFeatures = [
  { id: "featured" },
  { id: "paa" },
  { id: "sitelinks" },
  { id: "image" },
  { id: "video" },
  { id: "ai" },
] as const;

const serpAliases: Record<string, string[]> = {
  featured: ["snippet", "featured"],
  image: ["image", "images"],
  paa: ["people", "paa"],
  sitelinks: ["sitelinks"],
  video: ["video"],
  ai: ["ai"],
};

function inPositionBucket(position: number, bucket: PositionBucketId) {
  if (bucket === "top3") {
    return position <= 3;
  }
  if (bucket === "4-10") {
    return position > 3 && position <= 10;
  }
  if (bucket === "top10") {
    return position <= 10;
  }
  if (bucket === "11-20") {
    return position > 10 && position <= 20;
  }
  if (bucket === "21-50") {
    return position > 20 && position <= 50;
  }
  if (bucket === "11-50") {
    return position > 10 && position <= 50;
  }
  return position > 50 && position <= 100;
}

function matchesChange(row: KeywordRow, change: ChangeFilter) {
  if (change === "any") {
    return true;
  }
  if (change === "up") {
    return row.positionBaseline !== null && row.positionBaseline > row.position;
  }
  if (change === "down") {
    return row.positionBaseline !== null && row.positionBaseline < row.position;
  }
  if (change === "new") {
    return (row.positionBaseline === null || row.positionBaseline > 100) && row.position <= 100;
  }
  return row.positionBaseline !== null && row.positionBaseline <= 100 && row.position > 100;
}

export function matchesKeywordSearch(row: KeywordRow, searchValue: string) {
  const query = searchValue.trim().toLowerCase();
  if (!query) {
    return true;
  }
  return [
    row.keyword,
    row.id,
    row.rankingPath,
    row.targetUrl,
    row.tags.join(" "),
    row.topic,
    row.intent,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export function applyKeywordFilters(rows: KeywordRow[], filters: KeywordFilters) {
  const contains = filters.contains.trim().toLowerCase();
  return rows.filter((row) => {
    const volume = row.volume / 1000;
    const rowSerp = new Set(row.serpFeatures.map((item) => item.toLowerCase()));
    return (
      (!filters.position.length ||
        filters.position.some((bucket) => inPositionBucket(row.position, bucket))) &&
      matchesChange(row, filters.change) &&
      matchesKeywordSchedule(row.schedule.frequency, filters.schedule) &&
      volume >= filters.volMin &&
      (filters.volMax >= 50 || volume <= filters.volMax) &&
      (!contains || row.keyword.toLowerCase().includes(contains)) &&
      filters.tags.every((tag) => row.tags.includes(tag)) &&
      (!filters.topics.length || filters.topics.includes(row.topic ?? "")) &&
      (!filters.intents.length || filters.intents.includes(row.intent ?? "")) &&
      filters.serp.every((feature) =>
        (serpAliases[feature] ?? [feature]).some((alias) => rowSerp.has(alias)),
      ) &&
      (filters.lastCheck === "any" ||
        (filters.lastCheck === "not_checked"
          ? row.lastCheckStatus === null
          : row.lastCheckStatus === filters.lastCheck)) &&
      (!filters.wrongUrl ||
        hasUrlMismatch({
          position: row.hasRankData ? row.position : null,
          rankingUrl: row.rankingUrl,
          targetUrl: row.targetUrl,
        })) &&
      (!filters.urlChanged || row.rankingPages > 1) &&
      (!filters.aiOverviewShown || row.aiOverviewShown === true)
    );
  });
}

export function matchesKeywordSchedule(
  frequency: KeywordRow["schedule"]["frequency"],
  filter: ScheduleFilter = "any",
) {
  const state = frequency === "manual" || frequency === "paused" ? frequency : "automatic";
  return filter === "any" || state === filter;
}

export function getFilterChips(filters: KeywordFilters): KeywordFilterChip[] {
  const chips: KeywordFilterChip[] = [];
  if (filters.position.length) {
    chips.push({ key: "position" });
  }
  if (filters.change !== "any") {
    chips.push({ key: "change" });
  }
  if (filters.volMin > 0 || filters.volMax < 50) {
    chips.push({ key: "volume" });
  }
  if (filters.contains) {
    chips.push({ key: "contains" });
  }
  for (const tag of filters.tags) {
    chips.push({ key: `tag:${tag}` });
  }
  for (const topic of filters.topics) {
    chips.push({ key: `topic:${topic}` });
  }
  for (const intent of filters.intents) {
    chips.push({ key: `intent:${intent}` });
  }
  for (const feature of filters.serp) {
    chips.push({ key: `serp:${feature}` });
  }
  if (filters.lastCheck !== "any") {
    chips.push({ key: "lastCheck" });
  }
  if (filters.measurementResult !== "any") chips.push({ key: "measurementResult" });
  if (filters.schedule !== "any") chips.push({ key: "schedule" });
  if (filters.wrongUrl) {
    chips.push({ key: "wrongUrl" });
  }
  if (filters.urlChanged) {
    chips.push({ key: "urlChanged" });
  }
  if (filters.aiOverviewShown) {
    chips.push({ key: "aiOverviewShown" });
  }
  return chips;
}

export function removeFilterChip(filters: KeywordFilters, key: string): KeywordFilters {
  if (key.startsWith("tag:")) {
    return { ...filters, tags: filters.tags.filter((tag) => tag !== key.slice(4)) };
  }
  if (key.startsWith("topic:")) {
    return { ...filters, topics: filters.topics.filter((topic) => topic !== key.slice(6)) };
  }
  if (key.startsWith("intent:")) {
    return { ...filters, intents: filters.intents.filter((intent) => intent !== key.slice(7)) };
  }
  if (key.startsWith("serp:")) {
    return { ...filters, serp: filters.serp.filter((feature) => feature !== key.slice(5)) };
  }
  const reset = emptyKeywordFilters;
  if (key === "volume") {
    return { ...filters, volMax: reset.volMax, volMin: reset.volMin };
  }
  if (key === "position") {
    return { ...filters, position: reset.position };
  }
  if (key === "change") {
    return { ...filters, change: reset.change };
  }
  if (key === "contains") {
    return { ...filters, contains: reset.contains };
  }
  if (key === "lastCheck") {
    return { ...filters, lastCheck: reset.lastCheck };
  }
  if (key === "measurementResult" || key === "schedule") {
    return { ...filters, [key]: reset[key] };
  }
  if (key === "wrongUrl") {
    return { ...filters, wrongUrl: reset.wrongUrl };
  }
  if (key === "urlChanged") {
    return { ...filters, urlChanged: reset.urlChanged };
  }
  if (key === "aiOverviewShown") {
    return { ...filters, aiOverviewShown: reset.aiOverviewShown };
  }
  return filters;
}
