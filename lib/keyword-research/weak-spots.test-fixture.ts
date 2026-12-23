import { randomUUID } from "node:crypto";
import type { PaidCallPayment } from "@/lib/action-payment/paid-call";
import { requestCostLimit } from "@/lib/provider-usage/request-cost-limit";
import type { ProviderUsageObserver } from "@/lib/providers/usage";
import { decimalQuantity } from "@usagekit/providers";

type SerpCheckRow = {
  checkedAt: Date;
  countryCode: string;
  languageCode: string;
  normalizedKeyword: string;
  projectId: string;
  provider: string;
  results: unknown;
};
type CacheRow = { expiresAt: Date; key: string; storedAt: Date; value: unknown };
export type HttpCall = { body: Record<string, unknown>; url: string };

const SERP_PATH = "/serp/google/organic/live/advanced";
const RANKS_PATH = "/backlinks/bulk_ranks/live";
const GOTO_PATH = "/appendix/goto_url_converter";

/** In-memory storage, HTTP and accounting for the weak spots service. */
export const world = {
  attempts: [] as Array<{ costCents: number | null; estimateCents: number }>,
  cache: new Map<string, CacheRow>(),
  checks: new Map<string, SerpCheckRow>(),
  domain: "example.com" as string | null,
  http: [] as HttpCall[],
  paidCalls: [] as Array<{ itemCount: number; requests?: number }>,
  queries: 0,
  ranks: (targets: string[]): Response =>
    envelope([{ items: targets.map((target) => ({ rank: 500, target })) }], bulkCents(targets)),
  serp: (keyword: string): Response => serpPage([`${keyword.replaceAll(" ", "-")}.example.org`]),
};
const defaults = { ranks: world.ranks, serp: world.serp };

export function resetWorld() {
  world.attempts = [];
  world.cache.clear();
  world.checks.clear();
  world.domain = "example.com";
  world.http = [];
  world.paidCalls = [];
  world.queries = 0;
  Object.assign(world, defaults);
}

export function bulkCents(targets: readonly string[]) {
  return 2.4 + 0.0036 * targets.length;
}

export function envelope(result: unknown[], cents: number, statusCode = 20000) {
  return Response.json({
    cost: cents / 100,
    status_code: 20000,
    tasks: [{ result, status_code: statusCode, status_message: "status" }],
  });
}

export function serpPage(domains: string[], cents = 0.2) {
  const items = domains.map((domain, index) => ({
    domain,
    rank_group: index + 1,
    title: `Result ${index + 1}`,
    type: "organic",
    url: `https://${domain}/page`,
  }));
  return envelope([{ items }], cents);
}

export async function fakeFetch(url: string, init: { body: string }) {
  const [body] = JSON.parse(init.body) as Array<Record<string, unknown>>;
  world.http.push({ body, url });
  if (url.endsWith(SERP_PATH)) return world.serp(String(body.keyword));
  if (url.endsWith(RANKS_PATH)) return world.ranks(body.targets as string[]);
  if (url.endsWith(GOTO_PATH)) return envelope([], 0);
  throw new Error(`Unexpected request to ${url}`);
}

export const serpCalls = () => world.http.filter((call) => call.url.endsWith(SERP_PATH));
export const rankCalls = () => world.http.filter((call) => call.url.endsWith(RANKS_PATH));
export const chargedCents = () =>
  Number(world.attempts.reduce((sum, attempt) => sum + (attempt.costCents ?? 0), 0).toFixed(6));

type SerpCheckKey = Omit<SerpCheckRow, "checkedAt" | "provider" | "results">;
const checkKey = (row: SerpCheckKey) =>
  [row.projectId, row.normalizedKeyword, row.countryCode, row.languageCode].join("|");

export const fakePrisma = {
  $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
  keywordSerpCheck: {
    async findMany({ where }: { where: SerpCheckKey & { normalizedKeyword: { in: string[] } } }) {
      world.queries += 1;
      return [...world.checks.values()].filter(
        (row) =>
          row.projectId === where.projectId &&
          row.countryCode === where.countryCode &&
          row.languageCode === where.languageCode &&
          where.normalizedKeyword.in.includes(row.normalizedKeyword),
      );
    },
    async upsert(input: { create: SerpCheckRow; update: Partial<SerpCheckRow> }) {
      const key = checkKey(input.create);
      const existing = world.checks.get(key);
      const row = existing ? { ...existing, ...input.update } : input.create;
      world.checks.set(key, structuredClone(row));
    },
  },
  providerLookupCache: {
    async createMany({ data }: { data: CacheRow[] }) {
      for (const row of data) world.cache.set(row.key, structuredClone(row));
    },
    async deleteMany({ where }: { where: { key: { in: string[] } } }) {
      for (const key of where.key.in) world.cache.delete(key);
    },
    async findMany({ where }: { where: { key: { in: string[] } } }) {
      return where.key.in.flatMap((key) => world.cache.get(key) ?? []);
    },
  },
};

type PaidInput = {
  call: (
    credentials: { login: string; password: string; usageObserver: ProviderUsageObserver },
    usage: { tag?: string },
  ) => Promise<{ costCents: number }>;
  itemCount: number;
  maxCostCents?: number;
  payment?: PaidCallPayment;
  requests?: number;
};

/** One journal per paid call: every request reserves its own price and settles once. */
export async function fakePaidProviderCall(input: PaidInput) {
  world.paidCalls.push({ itemCount: input.itemCount, requests: input.requests });
  const limit = input.payment?.costLimit ?? requestCostLimit(input.maxCostCents);
  const own = new Map<string, { costCents: number | null; estimateCents: number }>();
  const observer: ProviderUsageObserver = {
    begin: (attempt) =>
      limit.admit(async () => {
        const body = JSON.parse(String(attempt?.request?.body)) as Array<{ targets?: string[] }>;
        const targets = body[0].targets;
        const estimateCents = targets ? bulkCents(targets) : 0.2;
        const remaining = limit.remaining();
        if (remaining !== undefined && Number(remaining) + 1e-9 < estimateCents)
          throw new Error("The accepted limit does not cover this request");
        const id = randomUUID();
        limit.reserve(id, [decimalQuantity(estimateCents.toFixed(4), "cents")], "0");
        const entry = { costCents: null, estimateCents };
        own.set(id, entry);
        world.attempts.push(entry);
        return id;
      }),
    async settle(id, receipt) {
      const entry = own.get(id);
      if (!entry || entry.costCents !== null) throw new Error("A request was settled twice");
      entry.costCents = receipt.costCents;
      limit.settle(id, receipt.costCents);
    },
  };
  try {
    await input.call({ login: "fixture", password: "fixture", usageObserver: observer }, {});
    return {
      costCents: [...own.values()].reduce((sum, entry) => sum + (entry.costCents ?? 0), 0),
    };
  } finally {
    await input.payment?.record({ attemptIds: [...own.keys()] });
  }
}

export const connection = {
  credentialSource: "own",
  credentialsEncrypted: "encrypted",
  id: "connection",
  provider: "dataforseo",
  publicId: "conn_a00000000000000000000000",
};

export const usLocation = {
  key: "US",
  value: {
    gl: "us",
    hl: "en",
    primaryGeoCode: 2840,
    primaryGeoName: "United States",
    secondaryGeoName: "United States",
  },
};

export function projectRow(id: string, connections = [connection]) {
  return {
    domain: world.domain,
    id,
    keywords: [],
    lookupCacheTtlSeconds: null,
    ownerId: "owner",
    providerConnections: connections,
    publicId: "prj_a00000000000000000000000",
    savedKeywords: [],
  };
}
