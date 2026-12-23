import {
  dataForSeoProviderModule,
  nativeProviderCatalog,
} from "@/lib/provider-rates/catalog-source";
import { formatQuantity } from "@usagekit/core";
import { createMeter } from "@usagekit/meter";
import { PricedRequest } from "@usagekit/providers";
import { createMemoryStore } from "@usagekit/store";
import { beforeEach, expect, test, vi } from "vitest";
import { estimatedFeatureCostCents, PROVIDER_FEATURE_RATES } from "./provider-rates";

beforeEach(() => vi.setSystemTime(new Date("2026-10-11T12:00:00Z")));
const operations = [
  ["ranked_keywords", "dataforseo_labs.google.ranked_keywords.live"],
  ["domain_rank_overview", "dataforseo_labs.google.domain_rank_overview.live"],
  ["historical_rank_overview", "dataforseo_labs.google.historical_rank_overview.live"],
  ["relevant_pages", "dataforseo_labs.google.relevant_pages.live"],
  ["competitors_domain", "dataforseo_labs.google.competitors_domain.live"],
  ["keyword_metrics", "dataforseo_labs.google.keyword_overview.live"],
  ["keyword_research_ideas", "dataforseo_labs.google.keyword_ideas.live"],
  ["keyword_research_related", "dataforseo_labs.google.related_keywords.live"],
  ["keyword_research_suggestions", "dataforseo_labs.google.keyword_suggestions.live"],
  ["backlinks_summary", "backlinks.summary.live"],
  ["backlinks_history", "backlinks.history.live"],
  ["backlinks_referring_domains", "backlinks.referring_domains.live"],
  ["backlinks_rows", "backlinks.backlinks.live"],
] as const;

test.each(operations)("%s estimates use the shared catalog formula", (feature, operation) => {
  const rate = PROVIDER_FEATURE_RATES.find((entry) => entry.feature === feature);
  if (!rate) throw new Error("Missing feature rate");
  for (const itemCount of [1, 100, 1000]) {
    for (const clickstream of [false, true]) {
      const quote = nativeProviderCatalog.estimate(
        { id: "fixture", provider: "dataforseo", fundingSource: "byok" },
        operation,
        {
          itemCount: String(itemCount),
          ...(feature.startsWith("backlinks_") ? {} : { clickstream: String(clickstream) }),
        },
      );
      const amount = quote.quantities.find((quantity) => quantity.unit === "cents");
      if (!amount) throw new Error("Missing quote amount");
      expect(
        estimatedFeatureCostCents(rate, itemCount, clickstream, {
          entries: [],
          manualAmountCents: null,
        }),
      ).toBe(Number(formatQuantity(amount)));
    }
  }
});

test.each([0, 1.55])(
  "ranked-keyword manual %s stays per call under every count",
  (manualAmountCents) => {
    const rate = PROVIDER_FEATURE_RATES.find((entry) => entry.feature === "ranked_keywords");
    if (!rate) throw new Error("Missing feature rate");
    for (const count of [1, 100, 1000]) {
      expect(estimatedFeatureCostCents(rate, count, true, { entries: [], manualAmountCents })).toBe(
        manualAmountCents,
      );
    }
  },
);

const weakSpotOperations = [
  ["keyword_serp_top", "serp.google.organic.live.advanced"],
  ["keyword_domain_ranks", "backlinks.bulk_ranks.live"],
] as const;

test.each([...operations, ...weakSpotOperations])(
  "%s keeps descriptor source and verification date",
  (feature, operation) => {
    const row = dataForSeoProviderModule.descriptor.prices.find(
      (price) => price.operation === operation,
    );
    const rate = PROVIDER_FEATURE_RATES.find((entry) => entry.feature === feature);
    expect(row).toBeDefined();
    expect(rate).toMatchObject({ checkedAt: row?.checkedAt, sourceUrl: row?.source });
  },
);

test("extended operations pass strict PricedRequest BYOK admission", async () => {
  const clock = { now: () => new Date("2026-10-11T12:00:00Z") };
  const meter = createMeter({ store: createMemoryStore({ clock, budgets: [] }), clock });
  const baseInput = {
    provider: "dataforseo" as const,
    scope: { namespace: "test", principal: "owner", connection: "connection" },
    fundingSource: "byok" as const,
    costOwner: "owner" as const,
    surface: "app" as const,
    source: "app" as const,
    estimate: [{ unit: "cents", value: 0n, scale: 0 }] as const,
  };

  const referring = await PricedRequest.price({
    catalog: nativeProviderCatalog,
    meter,
    input: { ...baseInput, operationId: "ref-op-1" },
    request: {
      method: "POST",
      url: "https://api.dataforseo.com/v3/backlinks/referring_domains/live",
      body: [{ target: "example.com", limit: 100, offset: 0, include_subdomains: true }],
    },
    rejectUnknown: true,
  });
  if (referring.matched.operation === "unknown")
    throw new Error("Expected referring domains match");
  expect(referring.matched.operation).toMatchObject({ id: "backlinks.referring_domains.live" });
  expect(referring.matched.options).toEqual({ itemCount: "100" });
  const refEstimate = nativeProviderCatalog.estimate(
    { id: "fixture", provider: "dataforseo", fundingSource: "byok" },
    "backlinks.referring_domains.live",
    referring.matched.options,
  );
  const firstRefQuantity = refEstimate.quantities[0];
  if (!firstRefQuantity) throw new Error("Expected referring domains estimate quantity");
  expect(Number(formatQuantity(firstRefQuantity))).toBeCloseTo(2.76, 6);

  const competitors = await PricedRequest.price({
    catalog: nativeProviderCatalog,
    meter,
    input: { ...baseInput, operationId: "comp-op-1" },
    request: {
      method: "POST",
      url: "https://api.dataforseo.com/v3/dataforseo_labs/google/competitors_domain/live",
      body: [{ target: "example.com", location_code: 2840, language_code: "en", limit: 50 }],
    },
    rejectUnknown: true,
  });
  if (competitors.matched.operation === "unknown") throw new Error("Expected competitors match");
  expect(competitors.matched.operation).toMatchObject({
    id: "dataforseo_labs.google.competitors_domain.live",
  });
  expect(competitors.matched.options).toEqual({ clickstream: "false", itemCount: "50" });
  const compEstimate = nativeProviderCatalog.estimate(
    { id: "fixture", provider: "dataforseo", fundingSource: "byok" },
    "dataforseo_labs.google.competitors_domain.live",
    competitors.matched.options,
  );
  const firstCompQuantity = compEstimate.quantities[0];
  if (!firstCompQuantity) throw new Error("Expected competitors estimate quantity");
  expect(Number(formatQuantity(firstCompQuantity))).toBeCloseTo(1.8, 6);

  const unknownField = await PricedRequest.price({
    catalog: nativeProviderCatalog,
    meter,
    input: { ...baseInput, operationId: "bad-op-1" },
    request: {
      method: "POST",
      url: "https://api.dataforseo.com/v3/backlinks/referring_domains/live",
      body: [{ target: "example.com", undocumented_field: true }],
    },
    rejectUnknown: true,
  });
  if (unknownField.matched.operation === "unknown") throw new Error("Expected unknownField match");
  expect(unknownField.matched.options).toEqual({ pricingUnknown: "true" });
  expect(
    "operation" in unknownField.admission && unknownField.admission.operation?.estimateSource,
  ).toBe("unknown");
  expect(unknownField.estimate[0]).toMatchObject({ unit: "requests" });
});
