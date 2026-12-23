import "server-only";
import { prisma } from "@/lib/db/prisma";
import { domainMatches } from "@/lib/domains/normalize";
import type { Prisma } from "@/lib/generated/prisma/client";
import { type ResearchScope, researchScopeForLocation } from "@/lib/research/scope";
import { z } from "zod";
import { normalizeResearchKeyword } from "./request-key";
import type { KeywordSerpStrength } from "./weak-spots";

export const WEAK_SPOT_REUSE_MS = 7 * 24 * 60 * 60 * 1000;

const storedResultSchema = z.object({
  domain: z.string().nullable(),
  domainRank: z.number().nullable(),
  position: z.number().int().positive(),
  /** False when the rank was never answered, so a later run asks again without a new SERP. */
  rankChecked: z.boolean().optional(),
  title: z.string().nullable(),
  url: z.string().nullable(),
});
const storedResultsSchema = z.array(storedResultSchema);

export type StoredSerpResult = z.infer<typeof storedResultSchema>;
export type StoredSerpCheck = { checkedAt: Date; results: StoredSerpResult[] };
export type SerpScope = Pick<ResearchScope, "countryCode" | "languageCode">;

/** Writes and reads must agree on the country and language, so both derive it here. */
export function serpScope(countryCode: string, languageCode: string): SerpScope {
  const scope = researchScopeForLocation({ countryCode, languageCode, languageLabel: "" });
  return { countryCode: scope.countryCode, languageCode: scope.languageCode };
}

/** A redirect without a destination has no domain, so there is no rank left to ask for. */
export function rankMissing(result: StoredSerpResult) {
  return (
    result.domain !== null && result.domainRank === null && (result.rankChecked ?? false) === false
  );
}

export function serpCheckFresh(check: StoredSerpCheck, now = Date.now()) {
  return check.checkedAt.getTime() + WEAK_SPOT_REUSE_MS > now;
}

export async function readSerpChecks(input: {
  keywords: readonly string[];
  scope: SerpScope;
  projectId: string;
}): Promise<Map<string, StoredSerpCheck>> {
  const checks = new Map<string, StoredSerpCheck>();
  const keywords = [...new Set(input.keywords)];
  if (!keywords.length) return checks;
  const rows = await prisma.keywordSerpCheck.findMany({
    select: { checkedAt: true, normalizedKeyword: true, results: true },
    where: {
      countryCode: input.scope.countryCode,
      languageCode: input.scope.languageCode,
      normalizedKeyword: { in: keywords },
      projectId: input.projectId,
    },
  });
  for (const row of rows) {
    const results = storedResultsSchema.safeParse(row.results);
    if (results.success)
      checks.set(row.normalizedKeyword, { checkedAt: row.checkedAt, results: results.data });
  }
  return checks;
}

export async function writeSerpCheck(input: {
  check: StoredSerpCheck;
  scope: SerpScope;
  normalizedKeyword: string;
  projectId: string;
  provider: string;
}) {
  const identity = {
    countryCode: input.scope.countryCode,
    languageCode: input.scope.languageCode,
    normalizedKeyword: input.normalizedKeyword,
    projectId: input.projectId,
  };
  const data = {
    checkedAt: input.check.checkedAt,
    provider: input.provider,
    results: input.check.results as Prisma.InputJsonValue,
  };
  await prisma.keywordSerpCheck.upsert({
    create: { ...identity, ...data },
    update: data,
    where: { projectId_normalizedKeyword_countryCode_languageCode: identity },
  });
}

/** Ownership follows the project domain of today, not the one at the time of the check. */
export function serpStrength(
  check: StoredSerpCheck,
  projectDomain: string | null,
): KeywordSerpStrength {
  return {
    checkedAt: check.checkedAt.toISOString(),
    ...(check.results.some(rankMissing) ? { ranksMissing: true as const } : {}),
    results: check.results
      .map(({ domain, domainRank, position, title, url }) => ({
        domain,
        domainRank,
        own: projectDomain !== null && domainMatches(domain, projectDomain),
        position,
        title,
        url,
      }))
      .sort((left, right) => left.position - right.position),
  };
}

/**
 * Adds stored checks to research rows with one query for the whole result. A check only
 * decorates a row, so failing to read it returns the research result as it is.
 */
export async function withStoredSerpStrength<Row extends { keyword: string }>(
  rows: Row[],
  input: { scope: SerpScope; projectDomain: string | null; projectId: string },
): Promise<Array<Row & { serpStrength?: KeywordSerpStrength }>> {
  let checks: Map<string, StoredSerpCheck>;
  try {
    checks = await readSerpChecks({
      keywords: rows.map((row) => normalizeResearchKeyword(row.keyword)),
      scope: input.scope,
      projectId: input.projectId,
    });
  } catch (error) {
    console.error("[keyword-research] Failed to read stored result pages.", error);
    return rows;
  }
  if (!checks.size) return rows;
  return rows.map((row) => {
    const check = checks.get(normalizeResearchKeyword(row.keyword));
    return check ? { ...row, serpStrength: serpStrength(check, input.projectDomain) } : row;
  });
}
