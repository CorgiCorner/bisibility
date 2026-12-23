import type { ProviderModule, ProviderRequest } from "@usagekit/providers";

export const BULK_RANKS_OPERATION = "backlinks.bulk_ranks.live";
export const BULK_RANKS_LIMIT = 1000;
export const REFERRING_DOMAINS_OPERATION = "backlinks.referring_domains.live";
export const COMPETITORS_DOMAIN_OPERATION = "dataforseo_labs.google.competitors_domain.live";

const REFERRING_DOMAINS_NEUTRAL = [
  "target",
  "include_subdomains",
  "exclude_internal_backlinks",
  "backlinks_status_type",
  "rank_scale",
  "filters",
  "order_by",
  "offset",
  "tag",
] as const;

const COMPETITORS_DOMAIN_NEUTRAL = [
  "target",
  "location_name",
  "location_code",
  "language_name",
  "language_code",
  "item_types",
  "exclude_top_domains",
  "ignore_synonyms",
  "filters",
  "order_by",
  "offset",
  "max_rank_group",
  "intersecting_domains",
  "tag",
] as const;

const BULK_RANKS_NEUTRAL = ["rank_scale", "tag"] as const;
const BULK_RANKS_ALLOWED = new Set<string>(["targets", ...BULK_RANKS_NEUTRAL]);
const REFERRING_DOMAINS_ALLOWED = new Set<string>(["limit", ...REFERRING_DOMAINS_NEUTRAL]);
const COMPETITORS_DOMAIN_ALLOWED = new Set<string>([
  "limit",
  "include_clickstream_data",
  ...COMPETITORS_DOMAIN_NEUTRAL,
]);

function parseSingleTask(body: unknown): Record<string, unknown> | null {
  let parsed = body;
  try {
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
  } catch {
    return null;
  }
  const task = Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : null;
  return task && typeof task === "object" && !Array.isArray(task)
    ? (task as Record<string, unknown>)
    : null;
}

function validTaskLimit(value: unknown): number | null {
  if (value === undefined) return 100;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 1000
    ? value
    : null;
}

function extractExtendedOptions(
  operationId: string,
  request: ProviderRequest,
): Record<string, string> {
  const task = parseSingleTask(request.body);
  if (!task) return { pricingUnknown: "true" };
  if (operationId === BULK_RANKS_OPERATION) {
    const targets = task.targets;
    if (
      !Array.isArray(targets) ||
      targets.length < 1 ||
      targets.length > BULK_RANKS_LIMIT ||
      Object.keys(task).some((key) => !BULK_RANKS_ALLOWED.has(key))
    )
      return { pricingUnknown: "true" };
    return { itemCount: String(targets.length) };
  }
  const allowed =
    operationId === REFERRING_DOMAINS_OPERATION
      ? REFERRING_DOMAINS_ALLOWED
      : COMPETITORS_DOMAIN_ALLOWED;
  for (const key of Object.keys(task)) {
    if (!allowed.has(key)) return { pricingUnknown: "true" };
  }
  const limit = validTaskLimit(task.limit);
  if (limit === null) return { pricingUnknown: "true" };
  if (operationId === REFERRING_DOMAINS_OPERATION) {
    return { itemCount: String(limit) };
  }
  if (
    task.include_clickstream_data !== undefined &&
    typeof task.include_clickstream_data !== "boolean"
  ) {
    return { pricingUnknown: "true" };
  }
  return {
    clickstream: String(task.include_clickstream_data === true),
    itemCount: String(limit),
  };
}

export function withExtendedDataForSeoPricing(base: ProviderModule): ProviderModule {
  return {
    descriptor: {
      ...base.descriptor,
      operations: [
        ...base.descriptor.operations,
        {
          id: BULK_RANKS_OPERATION,
          label: "Bulk domain ranks live",
          billable: true,
          requestPricing: {
            source: "https://dataforseo.com/pricing/backlinks/backlinks",
            formula: "2.4 + 0.0036 * targets.length cents",
            priceFields: { targets: { formula: "1..1000 targets per request" } },
            neutralFields: BULK_RANKS_NEUTRAL,
          },
          match: [{ method: "POST", path: "/v3/backlinks/bulk_ranks/live" }],
          costEvidence: "response",
          optionKeys: ["itemCount"],
        },
        {
          id: REFERRING_DOMAINS_OPERATION,
          label: "Referring domains live",
          billable: true,
          requestPricing: {
            source: "https://docs.dataforseo.com/v3/backlinks/referring_domains/live/",
            formula: "2.4 + 0.0036 * limit cents; documented default 100, range 1..1000",
            priceFields: {
              limit: {
                formula: "(base + per-item * limit); documented default, 1..1000; zero unknown",
                defaultCount: 100,
              },
            },
            neutralFields: [...REFERRING_DOMAINS_NEUTRAL],
          },
          match: [{ method: "POST", path: "/v3/backlinks/referring_domains/live" }],
          costEvidence: "response",
          optionKeys: ["itemCount"],
        },
        {
          id: COMPETITORS_DOMAIN_OPERATION,
          label: "Competitors domain live",
          billable: true,
          requestPricing: {
            source:
              "https://docs.dataforseo.com/v3/dataforseo_labs/google/competitors_domain/live/",
            formula: "(1.2 + 0.012 * limit) * (clickstream ? 2 : 1) cents",
            priceFields: {
              include_clickstream_data: { formula: "true doubles entire request charge" },
              limit: {
                formula: "(base + per-item * limit); documented default, 1..1000; zero unknown",
                defaultCount: 100,
              },
            },
            neutralFields: [...COMPETITORS_DOMAIN_NEUTRAL],
          },
          match: [{ method: "POST", path: "/v3/dataforseo_labs/google/competitors_domain/live" }],
          costEvidence: "response",
          optionKeys: ["itemCount", "clickstream"],
        },
      ],
      prices: [
        ...base.descriptor.prices,
        {
          validFrom: "2026-12-21",
          operation: BULK_RANKS_OPERATION,
          unit: "cents",
          perUnit: "2.4",
          calculation: { kind: "base_plus_items", itemCountOption: "itemCount", perItem: "0.0036" },
          source: "https://dataforseo.com/pricing/backlinks/backlinks",
          checkedAt: "2026-12-21",
        },
        {
          validFrom: "2026-09-25",
          operation: REFERRING_DOMAINS_OPERATION,
          unit: "cents",
          perUnit: "2.4",
          calculation: {
            kind: "base_plus_items",
            itemCountOption: "itemCount",
            perItem: "0.0036",
          },
          source: "https://dataforseo.com/pricing/backlinks/backlinks",
          checkedAt: "2026-09-25",
        },
        {
          validFrom: "2026-09-25",
          operation: COMPETITORS_DOMAIN_OPERATION,
          unit: "cents",
          perUnit: "1.2",
          calculation: {
            kind: "base_plus_items",
            itemCountOption: "itemCount",
            perItem: "0.012",
            multiplierOption: {
              key: "clickstream",
              value: "true",
              factor: "2",
            },
          },
          source: "https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api",
          checkedAt: "2026-09-25",
        },
      ],
    },
    extractors: {
      ...base.extractors,
      options: (operation, request) => {
        if (
          operation.id === BULK_RANKS_OPERATION ||
          operation.id === REFERRING_DOMAINS_OPERATION ||
          operation.id === COMPETITORS_DOMAIN_OPERATION
        ) {
          return extractExtendedOptions(operation.id, request);
        }
        return base.extractors.options(operation, request);
      },
    },
  };
}
