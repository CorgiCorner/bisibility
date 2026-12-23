import { normalizeDomain } from "@/lib/domains/normalize";
import { nativeProviderCatalog } from "@/lib/provider-rates/catalog-source";
import { BULK_RANKS_LIMIT } from "@/lib/provider-rates/dataforseo-extended-module";
import { ProviderAuthError } from "@/lib/providers/auth-error";
import { ProviderCallError } from "@/lib/providers/call-error";
import type { ProviderCredentials } from "@/lib/providers/types";
import type {
  OrganicTopInput,
  OrganicTopRow,
  WeakSpotMethods,
} from "@/lib/providers/weak-spot-types";
import {
  DataForSeoError,
  DataForSeoValidationError,
  withProviderErrorCode,
} from "./dataforseo-errors";
import { requestOrganicLive, resolveOrganicRedirects } from "./dataforseo-organic-live";
import { type DataForSeoResponse, dataForSeoResponseCostCents } from "./dataforseo-payload";
import { dataForSeoRankRequest, dataForSeoRankTask } from "./dataforseo-rank-request";
import { isRedirectRow } from "./redirect-resolution";

const BULK_RANKS_URL = "https://api.dataforseo.com/v3/backlinks/bulk_ranks/live";
const ORGANIC_TOP_DEPTH = 10;

type Dependencies = {
  request: (
    url: string,
    credentials: ProviderCredentials,
    payload: Record<string, unknown>,
  ) => Promise<DataForSeoResponse>;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function resultDomain(url: string | null, fallback: string | null) {
  try {
    if (url) return normalizeDomain(new URL(url).hostname);
  } catch {
    // A relative or malformed link leaves the domain reported next to it.
  }
  return fallback ? normalizeDomain(fallback) : null;
}

function organicTopRows(items: readonly unknown[]) {
  const rows = new Map<number, OrganicTopRow>();
  for (const value of items) {
    const item = record(value);
    const position = item?.rank_group;
    if (
      item?.type !== "organic" ||
      typeof position !== "number" ||
      !Number.isInteger(position) ||
      position < 1 ||
      position > ORGANIC_TOP_DEPTH ||
      rows.has(position)
    )
      continue;
    const unresolved = isRedirectRow(value);
    const url = unresolved ? null : text(item.url);
    rows.set(position, {
      domain: unresolved ? null : resultDomain(url, text(item.domain)),
      position,
      title: text(item.title),
      url,
    });
  }
  return [...rows.values()].sort((left, right) => left.position - right.position);
}

function organicTopRequest(input: OrganicTopInput, credentials: ProviderCredentials) {
  // Restoring altered results is billed as a second page, so this one-page read leaves it off.
  const rankInput = {
    ...input,
    credentials,
    depth: ORGANIC_TOP_DEPTH,
    device: "desktop",
    domain: "",
    restoreAlteredSerpResults: false,
  } as const;
  const native = dataForSeoRankRequest(rankInput);
  const matched = nativeProviderCatalog.match("dataforseo", {
    method: native.method,
    url: native.url,
    body: JSON.parse(native.body),
  });
  // Search operators multiply the page price, which the accepted estimate does not cover.
  const supported =
    matched.operation !== "unknown" && Number(matched.options.operatorCount ?? 0) === 0;
  return { native, rankInput, supported };
}

function organicTopTask(input: OrganicTopInput, credentials: ProviderCredentials) {
  const { native, rankInput, supported } = organicTopRequest(input, credentials);
  if (!supported)
    throw new DataForSeoValidationError("Search operators are not supported for this check.");
  return { native, payload: dataForSeoRankTask(rankInput), rankInput };
}

async function fetchOrganicTop(credentials: ProviderCredentials, input: OrganicTopInput) {
  const { native, payload, rankInput } = organicTopTask(input, credentials);
  const { data, items } = await requestOrganicLive(rankInput, payload, native);
  const costCents = dataForSeoResponseCostCents(data);
  if (items.some((item) => record(item) === null))
    throw new DataForSeoError(
      "DataForSEO SERP response did not include readable results.",
      false,
      undefined,
      costCents,
    );
  const resolution = await resolveOrganicRedirects(items, credentials, input);
  return { costCents, rows: organicTopRows(resolution.candidates) };
}

function authenticationFailure(error: unknown) {
  return error instanceof DataForSeoError && (error.httpStatus === 401 || error.httpStatus === 403);
}

function domainRanks(data: DataForSeoResponse, targets: readonly string[]) {
  const requested = new Set(targets);
  const ranks = new Map<string, number>();
  for (const value of data.tasks?.[0]?.result?.[0]?.items ?? []) {
    const item = record(value);
    const target = text(item?.target)?.toLowerCase();
    const rank = item?.rank;
    if (!target || !requested.has(target)) continue;
    if (typeof rank === "number" && Number.isFinite(rank) && rank >= 0) ranks.set(target, rank);
  }
  return ranks;
}

export function createDataForSeoWeakSpotMethods(deps: Dependencies): Required<WeakSpotMethods> {
  return {
    async fetchDomainRanks(credentials, input) {
      if (input.targets.length < 1 || input.targets.length > BULK_RANKS_LIMIT)
        throw new DataForSeoValidationError(
          `Domain ranks accept 1 to ${BULK_RANKS_LIMIT} targets per request.`,
        );
      const data = await deps.request(BULK_RANKS_URL, credentials, {
        targets: input.targets,
        rank_scale: "one_thousand",
        ...(input.tag ? { tag: input.tag } : {}),
      });
      return {
        costCents: dataForSeoResponseCostCents(data),
        ranks: domainRanks(data, input.targets),
      };
    },
    supportsOrganicTop: (input) => organicTopRequest(input, { login: "", password: "" }).supported,
    async fetchOrganicTop(credentials, input) {
      try {
        return await fetchOrganicTop(credentials, input);
      } catch (error) {
        if (authenticationFailure(error)) throw new ProviderAuthError("dataforseo");
        if (error instanceof ProviderCallError) throw withProviderErrorCode(error);
        throw error;
      }
    },
  };
}
