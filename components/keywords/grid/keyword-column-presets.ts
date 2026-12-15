import { defaultKeywordColumnVisibility } from "./keyword-data-table-config";

export const KEYWORD_COLUMN_PRESET_IDS = [
  "all",
  "monitoring",
  "research",
  "search_console",
] as const;

export type KeywordColumnPresetId = (typeof KEYWORD_COLUMN_PRESET_IDS)[number];

const PRESET_TOGGLE_COLUMNS = [
  "position",
  ...Object.keys(defaultKeywordColumnVisibility),
  "clicks",
  "impressions",
  "ctr",
] as const;

const ENABLED_BY_PRESET: Record<KeywordColumnPresetId, ReadonlySet<string>> = {
  all: new Set(PRESET_TOGGLE_COLUMNS),
  monitoring: new Set([
    "position",
    "change",
    "sparkline",
    "volume",
    "targetRanking",
    "location",
    "frequency",
    "lastChecked",
    "tags",
  ]),
  research: new Set([
    "position",
    "volume",
    "difficulty",
    "intent",
    "topic",
    "researchVolume",
    "researchTrend",
    "researchDifficulty",
    "researchCpc",
    "researchIntent",
    "researchSource",
    "researchAt",
  ]),
  search_console: new Set([
    "position",
    "clicks",
    "impressions",
    "ctr",
    "targetRanking",
    "location",
    "lastChecked",
  ]),
};

export function visibilityForKeywordColumnPreset(
  preset: KeywordColumnPresetId,
): Record<string, boolean> {
  const enabled = ENABLED_BY_PRESET[preset];
  const next: Record<string, boolean> = {};
  for (const columnId of PRESET_TOGGLE_COLUMNS) {
    next[columnId] = enabled.has(columnId);
  }
  return next;
}

export function detectKeywordColumnPreset(
  visibility: Readonly<Record<string, boolean>>,
): KeywordColumnPresetId | null {
  for (const preset of KEYWORD_COLUMN_PRESET_IDS) {
    const expected = ENABLED_BY_PRESET[preset];
    const matches = PRESET_TOGGLE_COLUMNS.every(
      (columnId) => (visibility[columnId] ?? true) === expected.has(columnId),
    );
    if (matches) return preset;
  }
  return null;
}
