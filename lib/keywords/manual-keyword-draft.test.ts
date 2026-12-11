import { KEYWORD_IMPORT_MAX, KEYWORD_TEXT_MAX } from "@/lib/schemas/keyword";
import { describe, expect, it } from "vitest";
import { analyzeManualKeywordDraft, extractKeywordsFromQuickFile } from "./manual-keyword-draft";

describe("analyzeManualKeywordDraft", () => {
  it("counts unique lines, in-paste duplicates, existing matches, and overly long lines", () => {
    const tooLong = "x".repeat(KEYWORD_TEXT_MAX + 1);
    const summary = analyzeManualKeywordDraft(
      ["SEO Tool", "seo tool", "rank tracker", tooLong].join("\n"),
      [{ keyword: "Rank Tracker" }],
    );

    expect(summary).toEqual({
      alreadyTrackedCount: 1,
      duplicateCount: 1,
      overLimit: false,
      tooLongCount: 1,
      total: 4,
      uniqueCount: 3,
    });
  });

  it("flags drafts exceeding KEYWORD_IMPORT_MAX unique keywords", () => {
    const raw = Array.from({ length: KEYWORD_IMPORT_MAX + 1 }, (_, i) => `kw ${i}`).join("\n");
    expect(analyzeManualKeywordDraft(raw).overLimit).toBe(true);
  });
});

describe("extractKeywordsFromQuickFile", () => {
  it("extracts keywords from plain TXT, semicolon CSV, and TSV inputs", () => {
    expect(extractKeywordsFromQuickFile("alpha\nbeta")).toEqual(["alpha", "beta"]);
    expect(extractKeywordsFromQuickFile("Słowo kluczowe;Kraj\nseo pl;PL\naudyt seo;PL")).toEqual([
      "seo pl",
      "audyt seo",
    ]);
    expect(extractKeywordsFromQuickFile("keyword\tcountry\nalpha\tUS")).toEqual(["alpha"]);
  });
});
