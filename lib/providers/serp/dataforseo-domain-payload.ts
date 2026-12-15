import type {
  DomainOverviewResult,
  DomainRankMetrics,
  HistoricalOverviewResult,
  OrganicCompetitorRow,
  OrganicCompetitorsResult,
  RelevantPageRow,
  RelevantPagesResult,
} from "@/lib/providers/types";
import {
  DataForSeoBillingError,
  DataForSeoError,
  DataForSeoValidationError,
  noSearchResults,
  validationFailure,
} from "./dataforseo-errors";
import { type DataForSeoResponse, dataForSeoResponseCostCents } from "./dataforseo-payload";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function finiteOrNull(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function string(value: unknown) {
  return typeof value === "string" ? value : "";
}

function sourceDate(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > (days[month - 1] ?? 0)) {
    return null;
  }
  return `${value}T00:00:00.000Z`;
}

function pageAddressInfo(value: unknown): { path: string; url?: string } | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return { path: trimmed };
  try {
    const parsed = new URL(trimmed);
    const path = parsed.pathname || "/";
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? { path, url: `${parsed.origin}${path}` }
      : { path };
  } catch {
    return null;
  }
}

function task(data: unknown) {
  const tasks = record(data).tasks;
  return Array.isArray(tasks) ? record(tasks[0]) : {};
}

function result(data: unknown) {
  const rows = task(data).result;
  return Array.isArray(rows) ? record(rows[0]) : {};
}

function responseCostCents(data: unknown) {
  return dataForSeoResponseCostCents(data as DataForSeoResponse);
}

function assertSuccess(data: unknown) {
  const root = record(data);
  const currentTask = task(data);
  const statusCode = number(currentTask.status_code || root.status_code);
  const message = string(currentTask.status_message || root.status_message);
  if (statusCode === 20000) return "success" as const;
  if (noSearchResults(statusCode, message)) return "empty" as const;
  const chargedCost = responseCostCents(data);
  const costCents = chargedCost > 0 ? chargedCost : null;
  if (
    (statusCode >= 40200 && statusCode < 40300) ||
    /balance|billing|payment required/i.test(message)
  ) {
    throw new DataForSeoBillingError(message || "Provider billing failed.", costCents);
  }
  if (validationFailure(message)) {
    throw new DataForSeoValidationError(message || "Provider validation failed.", costCents);
  }
  throw new DataForSeoError(
    message || "DataForSEO domain overview request failed.",
    false,
    undefined,
    costCents,
  );
}

function organicMetrics(item: JsonRecord): DomainRankMetrics | null {
  const metrics = record(item.metrics);
  const organic = record(metrics.organic);
  if (!organic || Object.keys(organic).length === 0) return null;
  const paidTrafficCost = finiteOrNull(organic.estimated_paid_traffic_cost);
  return {
    count: finiteOrNull(organic.count),
    etv: finiteOrNull(organic.etv),
    estimatedTrafficCostCents: paidTrafficCost === null ? null : Math.round(paidTrafficCost * 100),
    isDown: number(organic.is_down),
    isLost: number(organic.is_lost),
    isNew: number(organic.is_new),
    isUp: number(organic.is_up),
    pos1: number(organic.pos_1),
    pos11_20: number(organic.pos_11_20),
    pos21_30: number(organic.pos_21_30),
    pos2_3: number(organic.pos_2_3),
    pos31_40: number(organic.pos_31_40),
    pos41_50: number(organic.pos_41_50),
    pos4_10: number(organic.pos_4_10),
    pos51_60: number(organic.pos_51_60),
    pos61_70: number(organic.pos_61_70),
    pos71_80: number(organic.pos_71_80),
    pos81_90: number(organic.pos_81_90),
    pos91_100: number(organic.pos_91_100),
  };
}

export function dataForSeoDomainOverview(data: unknown): DomainOverviewResult {
  const status = assertSuccess(data);
  const page = result(data);
  const items = page.items;
  const firstItem = Array.isArray(items) ? record(items[0]) : {};
  return {
    costCents: responseCostCents(data),
    metrics: status === "empty" ? null : organicMetrics(firstItem),
    sourceSnapshotAt: null,
  };
}

export function dataForSeoLabsSourceSnapshotAt(data: unknown) {
  assertSuccess(data);
  return sourceDate(record(result(data).google).date_update);
}

export function dataForSeoHistoricalOverview(data: unknown): HistoricalOverviewResult {
  const status = assertSuccess(data);
  const items = result(data).items;
  const rows =
    status === "empty" || !Array.isArray(items)
      ? []
      : items.flatMap((raw) => {
          const item = record(raw);
          const year = finiteOrNull(item.year);
          const month = finiteOrNull(item.month);
          if (
            year === null ||
            month === null ||
            !Number.isInteger(year) ||
            year < 2020 ||
            !Number.isInteger(month) ||
            month < 1 ||
            month > 12
          ) {
            return [];
          }
          const metrics = organicMetrics(item);
          if (metrics === null) return [];
          return [{ year, month, metrics }];
        });
  return { costCents: responseCostCents(data), rows };
}

export function dataForSeoRelevantPages(data: unknown): RelevantPagesResult {
  const status = assertSuccess(data);
  const page = result(data);
  const items = Array.isArray(page.items) ? page.items : [];
  const rows =
    status === "empty"
      ? []
      : items.flatMap((raw) => {
          const item = record(raw);
          const address = pageAddressInfo(item.page_address);
          if (!address) return [];
          const metrics = organicMetrics(item);
          if (metrics === null) return [];
          return [
            {
              etv: metrics.etv,
              // Only aggregate page metrics are available; legacy keyword/delta fields stay null.
              etvDeltaPct: null,
              keywordCount: metrics.count,
              path: address.path,
              ...(address.url ? { url: address.url } : {}),
              topKeyword: null,
              topKeywordPosition: null,
            } satisfies RelevantPageRow,
          ];
        });
  const totalCountRaw = finiteOrNull(page.total_count);
  const totalCount =
    totalCountRaw !== null && Number.isInteger(totalCountRaw) && totalCountRaw >= 0
      ? totalCountRaw
      : 0;
  return { consumedCount: items.length, costCents: responseCostCents(data), rows, totalCount };
}

function normalizedCompetitorDomain(value: unknown) {
  return string(value)
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

export function dataForSeoOrganicCompetitors(
  data: unknown,
  targetDomain: string,
  targetKeywordsCount?: number | null,
): OrganicCompetitorsResult {
  const status = assertSuccess(data);
  const page = result(data);
  const selfDomain = normalizedCompetitorDomain(targetDomain);
  const items = status === "empty" || !Array.isArray(page.items) ? [] : page.items;
  const rows: OrganicCompetitorRow[] = items.flatMap((raw) => {
    const item = record(raw);
    const domain = normalizedCompetitorDomain(item.domain);
    if (!domain || domain === selfDomain) return [];
    const fullOrg = record(record(item.full_domain_metrics).organic);
    const overlapOrg = record(record(item.metrics).organic);
    const metricSource = Object.keys(fullOrg).length > 0 ? fullOrg : overlapOrg;
    const intersectionsRaw = finiteOrNull(item.intersections) ?? finiteOrNull(overlapOrg.count);
    const intersections = intersectionsRaw !== null ? Math.max(0, Math.round(intersectionsRaw)) : 0;
    const etv = finiteOrNull(metricSource.etv);
    const organicKeywordsRaw = finiteOrNull(metricSource.count);
    const denominator =
      targetKeywordsCount && targetKeywordsCount > 0 ? targetKeywordsCount : organicKeywordsRaw;
    const visibilityOverlapPct =
      denominator && denominator > 0
        ? Math.min(100, Math.round((intersections / denominator) * 1000) / 10)
        : null;
    return [
      {
        avgPosition: finiteOrNull(item.avg_position),
        domain,
        estimatedTraffic: etv,
        etv,
        intersections,
        organicKeywords: organicKeywordsRaw !== null ? Math.round(organicKeywordsRaw) : null,
        visibilityOverlapPct,
      },
    ];
  });
  const totalCountRaw = finiteOrNull(page.total_count);
  const totalCount =
    totalCountRaw !== null && Number.isInteger(totalCountRaw) && totalCountRaw >= 0
      ? totalCountRaw
      : rows.length;
  return { costCents: responseCostCents(data), rows, totalCount };
}
