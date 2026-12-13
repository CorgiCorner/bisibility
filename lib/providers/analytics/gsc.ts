import type {
  AnalyticsProvider,
  AnalyticsQueryStatsInput,
  AnalyticsTopQuery,
  ProviderCredentials,
  ProviderTestResult,
  QueryStatRow,
} from "@/lib/providers/types";
import { listGoogleSites, refreshGoogleAccessToken } from "./google-client";
import { preserveGoogleRequestFailure } from "./google-failure";
import { gscPropertyOption } from "./google-property-options";
import { readGscCredentials as readCredentials } from "./gsc-credentials";
import {
  createGscUrlInspectionSession,
  type GscUrlInspectionInput,
  type GscUrlInspectionResult,
  type GscUrlInspectionSession,
} from "./gsc-inspection";
import { hasGscCreatorProfilePrefix } from "./gsc-property";
import {
  fetchGscQueryStats,
  filterGscQueryStats,
  gscQueryDimensions,
} from "./gsc-query-pagination";
import {
  fetchSearchAnalyticsEnvelope,
  fetchSearchAnalyticsRows,
  type GscQueryInput,
  type GscRow,
  type GscSearchAnalyticsEnvelope,
} from "./gsc-search-analytics";
import { fetchGscSitemaps, type GscSitemapStatus } from "./gsc-sitemaps";

export type {
  GscUrlInspectionInput,
  GscUrlInspectionResult,
  GscUrlInspectionSession,
} from "./gsc-inspection";
export type {
  GscDataState,
  GscQueryInput,
  GscRow,
  GscScope,
  GscSearchAnalyticsEnvelope,
  GscSearchAnalyticsMetadata,
  GscSearchType,
} from "./gsc-search-analytics";
export type { GscSitemapStatus } from "./gsc-sitemaps";

function numberValue(value: unknown): number {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : 0;
}

function dateParam(date: Date) {
  return date.toISOString().slice(0, 10);
}

function utcDateOnly(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function last28DaysRange(now = new Date()) {
  const end = utcDateOnly(now);
  end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 27);

  return { endDate: dateParam(end), startDate: dateParam(start) };
}

function topQueryFromRow(row: GscRow): AnalyticsTopQuery | null {
  const query = row.keys[0]?.trim();
  if (!query) return null;
  return {
    clicks: numberValue(row.clicks),
    impressions: numberValue(row.impressions),
    query,
  };
}

function dimensionKey(row: GscRow, dimensions: readonly string[], name: string) {
  const index = dimensions.indexOf(name);
  if (index < 0) return undefined;
  const value = row.keys[index]?.trim();
  return value || undefined;
}

function queryStatFromRow(row: GscRow, dimensions: readonly string[]): QueryStatRow | null {
  const query = dimensionKey(row, dimensions, "query");
  if (!query) return null;
  const page = dimensionKey(row, dimensions, "page");
  const country = dimensionKey(row, dimensions, "country")?.toLowerCase();
  const device = dimensionKey(row, dimensions, "device")?.toLowerCase();
  return {
    clicks: numberValue(row.clicks),
    ctr: numberValue(row.ctr),
    impressions: numberValue(row.impressions),
    position: numberValue(row.position),
    query,
    ...(page ? { page } : {}),
    ...(country ? { country } : {}),
    ...(device ? { device } : {}),
  };
}

export type GscAnalyticsProvider = AnalyticsProvider & {
  createUrlInspectionSession(creds: ProviderCredentials): Promise<GscUrlInspectionSession>;
  fetchSearchAnalytics(input: GscQueryInput): Promise<GscRow[]>;
  fetchSearchAnalyticsEnvelope(input: GscQueryInput): Promise<GscSearchAnalyticsEnvelope>;
  fetchTopQueries(
    credentials: ProviderCredentials,
    input: { limit: number },
  ): Promise<AnalyticsTopQuery[]>;
  fetchQueryStats(
    credentials: ProviderCredentials,
    input: AnalyticsQueryStatsInput,
  ): Promise<QueryStatRow[]>;
  listSitemaps(creds: ProviderCredentials): Promise<GscSitemapStatus[]>;
  getSitemapStatus(creds: ProviderCredentials, feedpath: string): Promise<GscSitemapStatus>;
  inspectUrl(
    creds: ProviderCredentials,
    input: GscUrlInspectionInput,
  ): Promise<GscUrlInspectionResult>;
};

export const gscAnalyticsProvider: GscAnalyticsProvider = {
  id: "gsc",
  label: "Google Search Console",

  async createUrlInspectionSession(creds: ProviderCredentials): Promise<GscUrlInspectionSession> {
    return createGscUrlInspectionSession(creds);
  },

  async testConnection(creds: ProviderCredentials): Promise<ProviderTestResult> {
    try {
      const { property, refreshToken } = readCredentials(creds);
      const accessToken = await refreshGoogleAccessToken(refreshToken, creds.onRefreshToken);
      const sites = await listGoogleSites(accessToken);
      const match = sites.map(gscPropertyOption).find((site) => site?.value === property);
      const platform = hasGscCreatorProfilePrefix(property);
      const display = platform ? "the platform property" : property;
      if (!match) {
        return {
          message: `Connected, but ${display} is not in this account's verified sites.`,
          ok: false,
        };
      }
      return { message: `Connected · ${display} (${match.permissionLevel}).`, ok: true };
    } catch (error) {
      preserveGoogleRequestFailure(error);
      return {
        message: error instanceof Error ? error.message : "Search Console connection test failed.",
        ok: false,
      };
    }
  },

  async fetchSearchAnalytics(input: GscQueryInput): Promise<GscRow[]> {
    return fetchSearchAnalyticsRows(input);
  },

  // Totals and freshness are read from the envelope; rows alone cannot carry either.
  async fetchSearchAnalyticsEnvelope(input: GscQueryInput): Promise<GscSearchAnalyticsEnvelope> {
    return fetchSearchAnalyticsEnvelope(input);
  },

  async fetchTopQueries(
    credentials: ProviderCredentials,
    input: { limit: number },
  ): Promise<AnalyticsTopQuery[]> {
    const range = last28DaysRange();
    const rows = await fetchSearchAnalyticsRows({
      credentials,
      dimensions: ["query"],
      endDate: range.endDate,
      rowLimit: input.limit,
      startDate: range.startDate,
    });
    return rows.flatMap((row) => {
      const query = topQueryFromRow(row);
      return query ? [query] : [];
    });
  },

  async fetchQueryStats(
    credentials: ProviderCredentials,
    input: AnalyticsQueryStatsInput,
  ): Promise<QueryStatRow[]> {
    const dimensions = gscQueryDimensions(input);
    const rows = await fetchGscQueryStats(credentials, input, fetchSearchAnalyticsRows);
    const stats = rows.flatMap((row) => {
      const stat = queryStatFromRow(row, dimensions);
      return stat ? [stat] : [];
    });
    return filterGscQueryStats(stats, input);
  },

  async listSitemaps(creds) {
    return fetchGscSitemaps(creds);
  },

  async getSitemapStatus(creds, feedpath) {
    const [sitemap] = await fetchGscSitemaps(creds, feedpath);
    return sitemap;
  },

  // URL Inspection reports the indexed state Google already knows about. It is
  // not a live crawl, so sync callers keep it bounded and incremental.
  async inspectUrl(
    creds: ProviderCredentials,
    input: GscUrlInspectionInput,
  ): Promise<GscUrlInspectionResult> {
    const session = await createGscUrlInspectionSession(creds);
    return session.inspectUrl(input);
  },
};
