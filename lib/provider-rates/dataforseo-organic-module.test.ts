import { formatQuantity } from "@usagekit/core";
import { createCatalog, dataforseo } from "@usagekit/providers";
import { beforeEach, expect, test, vi } from "vitest";
import { nativeProviderCatalog } from "./catalog-source";

beforeEach(() => vi.setSystemTime(new Date("2026-11-19T12:00:00Z")));

const LIVE = "/v3/serp/google/organic/live/advanced";
const QUEUED = "/v3/serp/google/organic/task_post";
const connection = { id: "fixture", provider: "dataforseo", fundingSource: "byok" } as const;

function quote(url: string, task: Record<string, unknown>) {
  const matched = nativeProviderCatalog.match("dataforseo", { method: "POST", url, body: [task] });
  if (matched.operation === "unknown") throw new Error("Unmatched request");
  const estimate = nativeProviderCatalog.estimate(
    connection,
    matched.operation.id,
    matched.options,
  );
  const cents = estimate.quantities.find((quantity) => quantity.unit === "cents");
  return {
    options: matched.options,
    source: estimate.source,
    cents: cents ? Number(formatQuantity(cents)) : null,
  };
}
const flagged = (task: Record<string, unknown>) => ({ ...task, resolve_poisoned_results: true });

test.each([
  // DataForSEO: Live $0.002 -> $0.004, Standard normal $0.0006 -> $0.0012, high $0.0012 -> $0.0024.
  [LIVE, {}, 0.2, 0.4],
  [QUEUED, { priority: 1 }, 0.06, 0.12],
  [QUEUED, { priority: 2 }, 0.12, 0.24],
] as const)(
  "a one-page %s task %j costs one more page with the field",
  (url, mode, plain, total) => {
    const task = { keyword: "rank tracker", depth: 10, search_param: "&nfpr=1", ...mode };
    expect(quote(url, task)).toMatchObject({ cents: plain, source: "list" });
    expect(quote(url, flagged(task))).toMatchObject({ cents: total, source: "list" });
    expect(quote(url, flagged(task)).options).toMatchObject({ resolvePoisoned: "true" });
  },
);

test.each([
  [10, 0.4],
  [20, 0.6],
  [50, 1.2],
  [100, 2.2],
] as const)("the surcharge is one fixed page at depth %i, not one per page", (depth, total) => {
  expect(quote(LIVE, flagged({ keyword: "rank tracker", depth })).cents).toBe(total);
  expect(quote(QUEUED, flagged({ keyword: "rank tracker", depth, priority: 1 })).cents).toBe(
    Number(((total * 0.06) / 0.2).toFixed(6)),
  );
});

test("early stopping stays price-neutral next to the field", () => {
  const stop = {
    find_targets_in: ["organic"],
    stop_crawl_on_match: [{ match_type: "with_subdomains", match_value: "example.com" }],
  };
  const task = flagged({ keyword: "rank tracker", depth: 100, search_param: "&nfpr=1" });
  expect(quote(LIVE, { ...task, ...stop })).toEqual(quote(LIVE, task));
});

test("search operators bound the surcharge page like every other page", () => {
  expect(quote(LIVE, flagged({ keyword: "site:example.com", depth: 10 })).cents).toBe(2);
});

test.each([
  ["a value the transport never sends", { resolve_poisoned_results: false }],
  ["a non-boolean value", { resolve_poisoned_results: "true" }],
  ["a Web-mode search parameter", { resolve_poisoned_results: true, search_param: "&udm=14" }],
  ["an encoded Web-mode parameter", { resolve_poisoned_results: true, search_param: "%26udm=web" }],
])("refuses a price for %s", (_name, extra) => {
  const priced = quote(LIVE, { keyword: "rank tracker", depth: 10, ...extra });
  expect(priced).toMatchObject({ source: "unknown", cents: null });
  expect(priced.options.pricingUnknown).toBe("true");
});

test("without this layer the packaged module cannot price the field at all", () => {
  const packaged = createCatalog({ providers: [dataforseo], enabled: ["dataforseo"] });
  const matched = packaged.match("dataforseo", {
    method: "POST",
    url: LIVE,
    body: [flagged({ keyword: "rank tracker", depth: 10 })],
  });
  expect(matched.operation === "unknown" ? null : matched.options.pricingUnknown).toBe("true");
});

test("other operations and unflagged requests are delegated unchanged", () => {
  const packaged = createCatalog({ providers: [dataforseo], enabled: ["dataforseo"] });
  const request = {
    method: "POST",
    url: "/v3/dataforseo_labs/google/ranked_keywords/live",
    body: [{ target: "example.com", limit: 100 }],
  };
  expect(nativeProviderCatalog.match("dataforseo", request)).toEqual(
    packaged.match("dataforseo", request),
  );
  expect(quote(LIVE, { keyword: "rank tracker", depth: 100 }).options).toEqual({ depth: "100" });
});
