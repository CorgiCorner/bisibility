import { parseKeywordLines } from "@/lib/keywords/add-keyword-drawer-shared";
import { parseKeywordImportCsvKeywords } from "@/lib/keywords/import-csv-parser";
import { KEYWORD_IMPORT_MAX, KEYWORD_TEXT_MAX } from "@/lib/schemas/keyword";

export type ManualKeywordDraftSummary = {
  alreadyTrackedCount: number;
  duplicateCount: number;
  overLimit: boolean;
  tooLongCount: number;
  total: number;
  uniqueCount: number;
};

/**
 * Analyzes pasted manual keywords for quota, in-paste duplicates, existing tracked
 * keywords, and per-line length limits without blocking free-form typing.
 */
export function analyzeManualKeywordDraft(
  raw: string,
  existingKeywords: readonly { keyword: string }[] = [],
): ManualKeywordDraftSummary {
  const lines = parseKeywordLines(raw);
  const existingSet = new Set(
    existingKeywords.map((item) => item.keyword.trim().toLowerCase()).filter(Boolean),
  );
  const seen = new Set<string>();
  let duplicateCount = 0;
  let alreadyTrackedCount = 0;
  let tooLongCount = 0;

  for (const line of lines) {
    if (line.length > KEYWORD_TEXT_MAX) tooLongCount += 1;
    const normalized = line.toLowerCase();
    if (seen.has(normalized)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(normalized);
    if (existingSet.has(normalized)) alreadyTrackedCount += 1;
  }

  return {
    alreadyTrackedCount,
    duplicateCount,
    overLimit: seen.size > KEYWORD_IMPORT_MAX,
    tooLongCount,
    total: lines.length,
    uniqueCount: seen.size,
  };
}

/** Extracts keywords from uploaded .txt, .csv, or .tsv files for quick drawer paste. */
export function extractKeywordsFromQuickFile(text: string): string[] {
  return parseKeywordImportCsvKeywords(text);
}
