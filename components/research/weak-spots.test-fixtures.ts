import type { KeywordResearchRow } from "@/lib/keyword-research/types";
import type { KeywordSerpStrength, KeywordWeakSpotsRow } from "@/lib/keyword-research/weak-spots";

const DOMAINS = [
  "calculator.example.com",
  "loans.example.org",
  "money-guide.example.com",
  "bank.example.org",
  "compare-every-home-loan-offer.example.com",
  "forum.example.org",
  "news.example.com",
  "advisor.example.org",
  "small-shop.example.com",
  "wiki.example.org",
];

export const WEAK_SPOTS_CHECKED_AT = "2026-12-07T18:00:00.000Z";

export function serpStrengthFixture(
  ranks: readonly (number | null)[],
  { own, unresolved }: { own?: number; unresolved?: number } = {},
): KeywordSerpStrength {
  return {
    checkedAt: WEAK_SPOTS_CHECKED_AT,
    results: ranks.map((domainRank, index) => {
      const position = index + 1;
      const domain = position === unresolved ? null : DOMAINS[index % DOMAINS.length];
      return {
        domain,
        domainRank,
        own: position === own,
        position,
        title: null,
        url: domain ? `https://${domain}/` : null,
      };
    }),
  };
}

export const weakSpotStrengths = {
  easy: serpStrengthFixture([0, 151, 88, 188, 0, 993, 495, 0, 117, 0], { own: 9 }),
  few: serpStrengthFixture([993, 66, 0, 136, 188, 214, 243, 620, 1000, 620]),
  hard: serpStrengthFixture([567, 270, 567, 567, 567, 567, 567, 270, 537]),
  unknown: serpStrengthFixture([null, null, null, null, null, null, null, null, null, null], {
    unresolved: 4,
  }),
};

export function weakSpotRow(
  keyword: string,
  overrides: Partial<KeywordResearchRow> = {},
): KeywordResearchRow {
  return {
    alreadySaved: false,
    alreadyTracked: false,
    competition: 0.42,
    cpcCents: 410,
    difficulty: 38,
    intent: "transactional",
    keyword,
    monthlyTrend: [],
    searchVolume: 500,
    source: "idea",
    ...overrides,
  };
}

const strengthsByIndex = [
  weakSpotStrengths.easy,
  weakSpotStrengths.few,
  weakSpotStrengths.hard,
  weakSpotStrengths.unknown,
];

export function weakSpotResults(keywords: readonly string[]): KeywordWeakSpotsRow[] {
  return keywords.map((keyword, index) => ({
    keyword,
    serpStrength: strengthsByIndex[index % strengthsByIndex.length] ?? null,
  }));
}
