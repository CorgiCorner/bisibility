import "server-only";

import {
  type CompetitorPolicy,
  competitorAppliesToMarket,
} from "@/lib/competitors/serp-comparison";
import { prisma } from "@/lib/db/prisma";
import { domainMatches, normalizeDomain } from "@/lib/domains/normalize";
import type { MarketGridViewRow } from "@/lib/keywords/market-grid-model";
import { storedOrganicDomainRanks } from "@/lib/rank-check/organic-ranks";
import { loadCompetitorPolicies } from "./competitor-policies";
import type {
  RankTrackerCompetitorComparison,
  RankTrackerCompetitorOption,
  RankTrackerCompetitorRowFact,
} from "./rank-tracker-competitor-compare-model";
import type { RankTrackerQualityRow } from "./rank-tracker-report-model";

type CompareCheckRecord = {
  observationRun: {
    items: readonly { domain: string | null; rankGroup: number | null; url: string | null }[];
  } | null;
  organicRanks: unknown;
  publicId: string;
};

type CompareDb = {
  competitor: Pick<typeof prisma, "competitor">["competitor"];
  keyword: {
    findMany: (args: {
      select: { locationId: true; publicId: true };
      where: { projectId: string; publicId: { in: string[] } };
    }) => Promise<{ locationId: string; publicId: string }[]>;
  };
  rankCheck: {
    findMany: (args: unknown) => Promise<CompareCheckRecord[]>;
  };
};

function selectCompetitor(
  policies: readonly CompetitorPolicy[],
  requested: string | null,
): CompetitorPolicy | null {
  const value = requested?.trim();
  if (!value) return null;
  const byId = policies.find((item) => item.publicId === value);
  if (byId) return byId;
  const normalized = normalizeDomain(value);
  if (!normalized) return null;
  return policies.find((item) => normalizeDomain(item.domain) === normalized) ?? null;
}

function bestRivalMatch(
  check: CompareCheckRecord | undefined,
  domain: string,
): RankTrackerCompetitorRowFact {
  if (!check) return { inMarket: true, position: null, url: null };
  const items = check.observationRun?.items ?? [];
  if (items.length > 0) {
    const match = items
      .filter(
        (item): item is { domain: string; rankGroup: number; url: string | null } =>
          Boolean(item.domain) &&
          domainMatches(item.domain, domain) &&
          item.rankGroup !== null &&
          Number.isInteger(item.rankGroup) &&
          item.rankGroup > 0,
      )
      .sort((a, b) => a.rankGroup - b.rankGroup)[0];
    return { inMarket: true, position: match?.rankGroup ?? null, url: match?.url ?? null };
  }
  const compact = storedOrganicDomainRanks(check.organicRanks);
  if (!compact?.length) return { inMarket: true, position: null, url: null };
  const match = compact
    .filter((entry) => domainMatches(entry.domain, domain) && entry.position > 0)
    .sort((a, b) => a.position - b.position)[0];
  return { inMarket: true, position: match?.position ?? null, url: null };
}

function currentCheckPublicId(row: MarketGridViewRow): string | null {
  return (row as unknown as RankTrackerQualityRow).rankQuality?.current?.id ?? null;
}

export async function loadRankTrackerCompetitorCompareData(
  projectId: string,
  rows: readonly MarketGridViewRow[],
  requestedCompare: string | null,
  db: CompareDb = prisma as unknown as CompareDb,
): Promise<{
  comparison: RankTrackerCompetitorComparison | null;
  competitors: RankTrackerCompetitorOption[];
}> {
  const policies = await loadCompetitorPolicies(projectId, db);
  const competitors = policies.map(({ domain, label, publicId }) => ({ domain, label, publicId }));
  const selected = selectCompetitor(policies, requestedCompare);
  if (!selected) return { competitors, comparison: null };

  const leaves = rows.flatMap((row) => (row.subRows?.length ? row.subRows : [row]));
  const leafIds = [...new Set(leaves.map((row) => row.id))];
  const checkIds = [...new Set(leaves.flatMap((row) => currentCheckPublicId(row) ?? []))];

  const [keywordRows, checkRows] = await Promise.all([
    leafIds.length > 0
      ? db.keyword.findMany({
          where: { projectId, publicId: { in: leafIds } },
          select: { publicId: true, locationId: true },
        })
      : Promise.resolve([]),
    checkIds.length > 0
      ? db.rankCheck.findMany({
          where: { publicId: { in: checkIds }, keyword: { projectId } },
          select: {
            publicId: true,
            organicRanks: true,
            observationRun: {
              select: {
                items: {
                  where: { resultKind: "organic_result", domain: { not: null } },
                  select: { domain: true, rankGroup: true, url: true },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const locationByPublicId = new Map(keywordRows.map((k) => [k.publicId, k.locationId]));
  const checkByPublicId = new Map(checkRows.map((c) => [c.publicId, c]));
  const factsByKeywordId: Record<string, RankTrackerCompetitorRowFact> = {};

  for (const leaf of leaves) {
    const locationId = locationByPublicId.get(leaf.id);
    const inMarket = locationId ? competitorAppliesToMarket(selected, locationId) : true;
    if (!inMarket) {
      factsByKeywordId[leaf.id] = { inMarket: false, position: null, url: null };
      continue;
    }
    const checkId = currentCheckPublicId(leaf);
    factsByKeywordId[leaf.id] = checkId
      ? bestRivalMatch(checkByPublicId.get(checkId), selected.domain)
      : { inMarket: true, position: null, url: null };
  }

  for (const row of rows) {
    if (!row.subRows?.length) continue;
    const subFacts = row.subRows.map((child) => factsByKeywordId[child.id]).filter(Boolean);
    const active = subFacts.filter((fact) => fact.inMarket);
    const best = active
      .filter(
        (fact): fact is RankTrackerCompetitorRowFact & { position: number } =>
          fact.position !== null,
      )
      .sort((a, b) => a.position - b.position)[0];
    factsByKeywordId[row.id] = {
      inMarket: active.length > 0,
      position: best?.position ?? null,
      url: best?.url ?? null,
    };
  }

  return {
    competitors,
    comparison: {
      competitor: { publicId: selected.publicId, domain: selected.domain, label: selected.label },
      factsByKeywordId,
    },
  };
}
