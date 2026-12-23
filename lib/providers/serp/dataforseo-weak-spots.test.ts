import {
  estimatedFeatureCostCents,
  keywordWeakSpotRates,
} from "@/lib/cost-estimate/provider-rates";
import { nativeProviderCatalog } from "@/lib/provider-rates/catalog-source";
import { testUsageObserver } from "@/lib/providers/usage-test-observer";
import { formatQuantity } from "@usagekit/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dataForSeoProvider } from "./dataforseo";
import converter from "./fixtures/goto/converter_full_page.json";

const location = {
  gl: "us",
  hl: "en",
  primaryGeoCode: 2840,
  primaryGeoName: "",
  secondaryGeoName: "",
};
const settle = vi.fn();
const credentials = {
  login: "fixture",
  password: "fixture",
  usageObserver: { ...testUsageObserver, settle },
};
const http = vi.fn();
beforeEach(() => vi.setSystemTime(new Date("2026-12-21T12:00:00Z")));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function response(items: unknown[], cost: number, status_code = 20000) {
  return Response.json({ status_code: 20000, cost, tasks: [{ status_code, result: [{ items }] }] });
}
function verifyRequest(path: string, body: unknown[], cents: number) {
  const url = `https://api.dataforseo.com/v3/${path}`;
  expect(http).toHaveBeenNthCalledWith(
    1,
    url,
    expect.objectContaining({ method: "POST", body: JSON.stringify(body) }),
  );
  const match = nativeProviderCatalog.match("dataforseo", { method: "POST", url, body });
  if (match.operation === "unknown") throw new Error("Missing price");
  const quote = nativeProviderCatalog.estimate(
    { id: "fixture", provider: "dataforseo", fundingSource: "byok" },
    match.operation.id,
    match.options,
  );
  expect(Number(formatQuantity(quote.quantities[0]))).toBe(cents);
  expect(settle).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    expect.objectContaining({ costCents: cents }),
  );
}
test("one live page resolves goto links and preserves unresolved positions", async () => {
  const [first, second] = converter.request[0].goto_urls;
  const organic = { type: "organic", rank_absolute: 7, domain: "example.com", title: "Result" };
  vi.stubGlobal(
    "fetch",
    http
      .mockResolvedValueOnce(
        response(
          [
            { ...organic, rank_group: 3, url: second },
            { ...organic, rank_group: 1, url: first },
            { ...organic, rank_group: 1, url: "https://example.org" },
            { ...organic, rank_group: 2, type: "paid" },
            { ...organic, rank_group: 11 },
          ],
          0.002,
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          status_code: 20000,
          tasks: [
            { status_code: 20000, result: [{ goto: first, url: "https://www.example.org/page" }] },
          ],
        }),
      ),
  );
  const result = await dataForSeoProvider.fetchOrganicTop?.(credentials, {
    location,
    keyword: "flowers",
  });
  expect(result).toEqual({
    costCents: 0.2,
    rows: [
      { position: 1, title: "Result", domain: "example.org", url: "https://www.example.org/page" },
      { position: 3, title: "Result", domain: null, url: null },
    ],
  });
  expect(http).toHaveBeenCalledTimes(2);
  verifyRequest(
    "serp/google/organic/live/advanced",
    [
      {
        depth: 10,
        language_code: "en",
        location_code: 2840,
        keyword: "flowers",
        search_param: "&nfpr=1",
        device: "desktop",
      },
    ],
    0.2,
  );
  expect(
    estimatedFeatureCostCents(keywordWeakSpotRates("dataforseo").serp, 3, false, {
      entries: [],
      manualAmountCents: null,
    }),
  ).toBe(0.6);
});
test("rejects expensive search operators before dispatch and accepts no search results", async () => {
  vi.stubGlobal("fetch", http.mockResolvedValueOnce(response([], 0, 40102)));
  await expect(
    dataForSeoProvider.fetchOrganicTop?.(credentials, { location, keyword: "site:example.com" }),
  ).rejects.toThrow();
  const supports = (keyword: string) =>
    dataForSeoProvider.supportsOrganicTop?.({ location, keyword });
  expect(["site:example.com", "covid: symptoms", "flowers"].map(supports)).toEqual([
    false,
    false,
    true,
  ]);
  expect(http).not.toHaveBeenCalled();
  await expect(
    dataForSeoProvider.fetchOrganicTop?.(credentials, { location, keyword: "flowers" }),
  ).resolves.toEqual({ rows: [], costCents: 0 });
});
test("bulk rank prices targets once and distinguishes zero from unknown", async () => {
  const targets = ["example.com", "example.org", "blog.example.org"];
  vi.stubGlobal(
    "fetch",
    http.mockResolvedValueOnce(
      response(
        [
          { target: targets[1], rank: null },
          { target: targets[0], rank: 0 },
        ],
        0.024108,
      ),
    ),
  );
  expect(await dataForSeoProvider.fetchDomainRanks?.(credentials, { targets })).toEqual({
    costCents: 2.4108,
    ranks: new Map([[targets[0], 0]]),
  });
  verifyRequest("backlinks/bulk_ranks/live", [{ targets, rank_scale: "one_thousand" }], 2.4108);
  expect(
    estimatedFeatureCostCents(keywordWeakSpotRates("dataforseo").ranks, 3, false, {
      entries: [],
      manualAmountCents: null,
    }),
  ).toBe(2.4108);
});
test.each([[], [Array(1001).fill("example.com")], [undefined]].map(([targets]) => ({ targets })))(
  "invalid bulk count is unpriced",
  ({ targets }) => {
    const match = nativeProviderCatalog.match("dataforseo", {
      method: "POST",
      url: "/v3/backlinks/bulk_ranks/live",
      body: [{ targets: targets ?? [] }],
    });
    expect(match).toMatchObject({ options: { pricingUnknown: "true" } });
  },
);
