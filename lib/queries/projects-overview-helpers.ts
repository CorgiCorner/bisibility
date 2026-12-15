import { snapshotMetrics } from "@/lib/domain-overview/metrics";
import { domainApex, domainHost, hasRecentVerification } from "@/lib/domain-verification/model";
import { trackedProjectDomain } from "@/lib/schemas/project";

type JsonRec = Record<string, unknown>;
export const asRecord = (v: unknown): JsonRec =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as JsonRec) : {};
export const asNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export type TrackedKeywordsBucketSummary = {
  total: number;
  checked: number;
  top3: number;
  top4_10: number;
  top11_20: number;
  pos21Plus: number;
  improved: number;
  declined: number;
  avgPosition: number | null;
  lastCheckedAt: string | null;
};

export function computeDomainVerified(
  domain: string,
  rows: Array<{
    domain: string;
    verifiedAt: Date | null;
    revokedAt: Date | null;
    proofScope: string | null;
  }>,
  now: Date,
): boolean {
  if (!domain) return false;
  try {
    const apex = domainApex(domain);
    const host = domainHost(domain);
    return rows.some(
      (r) =>
        r.domain === apex &&
        hasRecentVerification(r, now) &&
        (r.proofScope === "domain" || r.proofScope === `host:${host}`),
    );
  } catch {
    return false;
  }
}

export function summarizeTrackedKeywords(
  kwRows: Array<{ rankChecks: Array<{ position: number | null; checkedAt: Date }> }>,
): TrackedKeywordsBucketSummary {
  const tracked: TrackedKeywordsBucketSummary = {
    total: kwRows.length,
    checked: 0,
    top3: 0,
    top4_10: 0,
    top11_20: 0,
    pos21Plus: 0,
    improved: 0,
    declined: 0,
    avgPosition: null,
    lastCheckedAt: null,
  };
  let posSum = 0;
  let latestMs = 0;
  for (const kw of kwRows) {
    const [curr, prev] = kw.rankChecks;
    if (!curr) continue;
    const ms = curr.checkedAt.getTime();
    if (ms > latestMs) latestMs = ms;
    if (typeof curr.position === "number") {
      tracked.checked++;
      posSum += curr.position;
      if (curr.position <= 3) tracked.top3++;
      else if (curr.position <= 10) tracked.top4_10++;
      else if (curr.position <= 20) tracked.top11_20++;
      else tracked.pos21Plus++;
      if (prev && typeof prev.position === "number") {
        if (curr.position < prev.position) tracked.improved++;
        else if (curr.position > prev.position) tracked.declined++;
      }
    }
  }
  if (tracked.checked > 0) tracked.avgPosition = Number((posSum / tracked.checked).toFixed(1));
  if (latestMs > 0) tracked.lastCheckedAt = new Date(latestMs).toISOString();
  return tracked;
}

function normalizedTargetDomain(value: string): { apex: string; host: string } | null {
  const cleaned = trackedProjectDomain(value);
  if (!cleaned) return null;
  try {
    return { apex: domainApex(cleaned), host: domainHost(cleaned) };
  } catch {
    const host = cleaned.toLowerCase();
    return { apex: host, host };
  }
}

function stripWwwHost(host: string) {
  return host.startsWith("www.") ? host.slice(4) : host;
}

export function snapshotMatchesProjectDomain(
  projectDomain: string | null | undefined,
  target: unknown,
  scope?: unknown,
): boolean {
  if (typeof scope === "string" && scope === "page") return false;
  if (typeof projectDomain !== "string" || !projectDomain.trim()) return false;
  if (typeof target !== "string" || !target.trim()) return false;
  const project = normalizedTargetDomain(projectDomain);
  if (!project) return false;
  const candidate = normalizedTargetDomain(target);
  if (!candidate) return false;
  return (
    candidate.host === project.host || stripWwwHost(candidate.host) === stripWwwHost(project.host)
  );
}

export function pickProjectDomainSnapshot<T extends { projectId: string; target: unknown }>(
  snapshots: readonly T[],
  projectId: string,
  projectDomain: string,
  scopeOf: (item: T) => unknown,
): T | undefined {
  const project = normalizedTargetDomain(projectDomain);
  if (!project) return undefined;
  let wwwFallback: T | undefined;
  for (const item of snapshots) {
    if (item.projectId !== projectId) continue;
    const scope = scopeOf(item);
    if (!snapshotMatchesProjectDomain(projectDomain, item.target, scope)) continue;
    const candidate = typeof item.target === "string" ? normalizedTargetDomain(item.target) : null;
    if (candidate?.host === project.host) return item;
    wwwFallback ??= item;
  }
  return wwwFallback;
}

export function parseSiteAuditSummary(body: unknown) {
  const rec = asRecord(body);
  const summary = asRecord(rec.summary);
  const pages = asNum(summary.pages);
  if (pages <= 0) return null;
  const errors = asNum(summary.errors);
  const warnings = asNum(summary.warnings);
  const healthScore = Math.max(
    0,
    Math.min(100, Math.round(((pages - Math.min(pages, errors)) / pages) * 100)),
  );
  return { healthScore, pages, partial: rec.state === "partial", errors, warnings };
}

export function parseBacklinkSummary(
  row: { summary: unknown; history: unknown } | undefined,
  metricSeries: readonly number[] = [],
) {
  if (!row) return null;
  const sum = asRecord(row.summary);
  const referringDomains = asNum(sum.referringDomainsTotal);
  const series: number[] = [];
  if (Array.isArray(row.history) && row.history.length >= 2) {
    let running = referringDomains;
    for (const item of row.history.slice(-12).reverse()) {
      series.unshift(Math.max(0, Math.round(running)));
      const rec = asRecord(item);
      running -= asNum(rec.newReferringDomains) - asNum(rec.lostReferringDomains);
    }
  }
  return {
    referringDomains,
    referringDomainsDelta: asNum(sum.newReferringDomains) - asNum(sum.lostReferringDomains),
    backlinksTotal: asNum(sum.backlinksTotal),
    domainRank: asNum(sum.domainRank),
    series: series.length >= 2 ? series : [...metricSeries.slice(-12)],
  };
}

export function parseDomainOverviewSummary(
  row: { overview: unknown; previousOverview: unknown; history: unknown } | undefined,
  metricPoints: ReadonlyArray<{
    organicTraffic: number | null;
    organicKeywords: number | null;
  }> = [],
) {
  if (!row) return null;
  const curr = snapshotMetrics(row.overview);
  if (!curr) return null;
  const prev = snapshotMetrics(row.previousOverview);
  const trafficSeries: number[] = [];
  const keywordsSeries: number[] = [];
  if (Array.isArray(row.history)) {
    for (const entry of row.history.slice(-12)) {
      const rec = asRecord(entry);
      const etv = rec.etv ?? rec.organicEtv;
      const count = rec.count ?? rec.organicKeywords;
      if (typeof etv === "number" && Number.isFinite(etv)) trafficSeries.push(Math.round(etv));
      if (typeof count === "number" && Number.isFinite(count))
        keywordsSeries.push(Math.round(count));
    }
  }
  const fallbackTraffic = metricPoints
    .slice(-12)
    .flatMap((pt) => (typeof pt.organicTraffic === "number" ? [pt.organicTraffic] : []));
  const fallbackKeywords = metricPoints
    .slice(-12)
    .flatMap((pt) => (typeof pt.organicKeywords === "number" ? [pt.organicKeywords] : []));
  return {
    organicTraffic: curr.etv !== null ? Math.round(curr.etv) : null,
    organicTrafficDelta:
      curr.etv !== null && prev?.etv !== null && prev?.etv !== undefined
        ? Math.round(curr.etv - prev.etv)
        : null,
    organicKeywords: curr.count !== null ? Math.round(curr.count) : null,
    organicKeywordsDelta:
      curr.count !== null && prev?.count !== null && prev?.count !== undefined
        ? Math.round(curr.count - prev.count)
        : null,
    trafficSeries: trafficSeries.length >= 2 ? trafficSeries : fallbackTraffic,
    keywordsSeries: keywordsSeries.length >= 2 ? keywordsSeries : fallbackKeywords,
  };
}

export function summarizeGscRows(
  gscRows: Array<{ date: Date; clicks: number; impressions: number; position: number }>,
  connected: boolean,
  currentCutoff: Date,
) {
  let clicks = 0;
  let prevClicks = 0;
  let impressions = 0;
  let prevImpressions = 0;
  let posWeight = 0;
  let prevPosWeight = 0;
  let currCount = 0;
  let prevCount = 0;
  const clicksSeries: number[] = [];
  const impressionsSeries: number[] = [];
  const ctrSeries: number[] = [];
  const positionSeries: number[] = [];
  for (const row of gscRows) {
    if (row.date >= currentCutoff) {
      clicks += row.clicks;
      impressions += row.impressions;
      posWeight += row.position * Math.max(1, row.impressions);
      clicksSeries.push(row.clicks);
      impressionsSeries.push(row.impressions);
      ctrSeries.push(
        row.impressions > 0 ? Number(((row.clicks / row.impressions) * 100).toFixed(1)) : 0,
      );
      positionSeries.push(Number(row.position.toFixed(1)));
      currCount++;
    } else {
      prevClicks += row.clicks;
      prevImpressions += row.impressions;
      prevPosWeight += row.position * Math.max(1, row.impressions);
      prevCount++;
    }
  }
  const hasMetrics = currCount > 0;
  const hasPrevious = hasMetrics && prevCount > 0;
  const ctr =
    hasMetrics && impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(1)) : null;
  const prevCtr = hasPrevious && prevImpressions > 0 ? (prevClicks / prevImpressions) * 100 : null;
  const avgPosition =
    hasMetrics && impressions > 0 ? Number((posWeight / impressions).toFixed(1)) : null;
  const prevAvgPosition =
    hasPrevious && prevImpressions > 0 ? prevPosWeight / prevImpressions : null;
  return {
    connected,
    clicks: hasMetrics ? clicks : null,
    clicksDelta: hasPrevious ? clicks - prevClicks : null,
    impressions: hasMetrics ? impressions : null,
    impressionsDelta: hasPrevious ? impressions - prevImpressions : null,
    ctr,
    ctrDelta: ctr !== null && prevCtr !== null ? Number((ctr - prevCtr).toFixed(1)) : null,
    avgPosition,
    positionDelta:
      avgPosition !== null && prevAvgPosition !== null
        ? Number((prevAvgPosition - avgPosition).toFixed(1))
        : null,
    clicksSeries,
    impressionsSeries,
    ctrSeries,
    positionSeries,
  };
}
