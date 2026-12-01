import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ANONYMOUS_CALCULATOR_DEFAULTS, defaultsFromPrefill } from "./calculator-defaults";
import {
  buildCostCalculatorHref,
  calculatorInputOverridesFromSearchParams,
} from "./calculator-query";
import {
  type CheckVolumeInput,
  type CostEstimate,
  type EstimateFrequency,
  type EstimateSelection,
  estimateCost,
  estimateCostAtUnitRate,
} from "./estimate";
import {
  frequencyDeltaCents,
  monthlyChecksFor,
  monthlyCostCentsFor,
  runCostCents,
} from "./project-estimate";
import { PROVIDER_RATES } from "./provider-rates";

// Characterize the adopted catalog prices across literal calculator inputs. Keep these
// values independent of the implementation so another catalog update needs explicit review.
const depths = [10, 20, 50, 100] as const;
const deviceModes = [
  ["desktop", 1],
  ["mobile", 1],
  ["both", 2],
] as const;
const frequencies: readonly EstimateFrequency[] = ["daily", "weekly", "monthly"];
const volumes = [
  [1, 1],
  [100, 1],
  [250, 3],
  [1000, 20],
] as const;
const selections: readonly (readonly [string, EstimateSelection])[] = [
  ["dataforseo", { optionKey: "standard" }],
  ["dataforseo", { optionKey: "priority" }],
  ["dataforseo", { optionKey: "live" }],
  ["serpapi", {}],
  ["serpapi", { planKey: "free" }],
  ["serpapi", { planKey: "starter" }],
  ["serpapi", { planKey: "developer" }],
  ["serpapi", { planKey: "production" }],
  ["serpapi", { planKey: "bigdata" }],
  ["local-sequence", { optionKey: "live" }],
];
const dataForSeo = { overrideCents: null, providerId: "dataforseo" };
const hundredKeywords = { deviceCount: 1, keywordCount: 100, locationCount: 1 } as const;

function rateFor(providerId: string) {
  const rate = PROVIDER_RATES.find((candidate) => candidate.providerId === providerId);
  if (!rate) throw new Error(`Unknown provider rate: ${providerId}`);
  return rate;
}

function flatten(estimate: CostEstimate) {
  return {
    ...estimate,
    selectedOption: estimate.selectedOption?.key ?? null,
    selectedPlan: estimate.selectedPlan?.planKey ?? null,
  };
}

function estimate(providerId: string, selection: EstimateSelection, volume: CheckVolumeInput) {
  return flatten(estimateCost(volume, rateFor(providerId), selection));
}

function fullGrid() {
  const rows: unknown[] = [];
  for (const [providerId, selection] of selections) {
    for (const depth of depths) {
      for (const [devices, deviceCount] of deviceModes) {
        for (const frequency of frequencies) {
          for (const [keywordCount, locationCount] of volumes) {
            const volume = { depth, deviceCount, frequency, keywordCount, locationCount };
            rows.push([
              providerId,
              selection,
              depth,
              devices,
              frequency,
              keywordCount,
              locationCount,
              estimate(providerId, selection, volume),
            ]);
          }
        }
      }
    }
  }
  return rows;
}

describe("cost calculator characterization", () => {
  it("keeps the anonymous defaults", () => {
    expect(ANONYMOUS_CALCULATOR_DEFAULTS).toEqual({
      inputs: {
        depth: 20,
        devices: "desktop",
        flatOptionKey: "live",
        frequency: "daily",
        keywordCount: 100,
        locationCount: 1,
        planKey: "auto",
        providerId: "dataforseo",
      },
    });
  });

  it("prices the anonymous defaults on DataForSEO live", () => {
    expect(
      estimate(
        "dataforseo",
        { optionKey: "live" },
        { ...hundredKeywords, depth: 20, frequency: "daily" },
      ),
    ).toEqual({
      billingUnitsPerCheck: 2,
      checksPerRun: 100,
      effectiveCostPerCheckCents: 0.6,
      exceedsLargestPlan: false,
      exceedsSelectedPlan: false,
      monthlyBillingUnits: 6000,
      monthlyChecks: 3000,
      monthlyCostCents: 1800,
      selectedOption: "live",
      selectedPlan: null,
    });
  });

  it.each([
    [
      "standard queue, top 100, both devices, weekly, 250 x 3",
      "dataforseo",
      { optionKey: "standard" },
      { depth: 100, deviceCount: 2, frequency: "weekly", keywordCount: 250, locationCount: 3 },
      {
        monthlyBillingUnits: 60000,
        monthlyChecks: 6000,
        monthlyCostCents: 3960,
        selectedOption: "standard",
      },
    ],
    [
      "priority queue, top 10, mobile, monthly, 1 x 1",
      "dataforseo",
      { optionKey: "priority" },
      { depth: 10, deviceCount: 1, frequency: "monthly", keywordCount: 1, locationCount: 1 },
      {
        monthlyBillingUnits: 1,
        monthlyChecks: 1,
        monthlyCostCents: 0.24,
        selectedOption: "priority",
      },
    ],
    [
      "self-hosted sequence, top 50, daily, 100 x 1",
      "local-sequence",
      { optionKey: "live" },
      { ...hundredKeywords, depth: 50, frequency: "daily" },
      {
        monthlyBillingUnits: 15000,
        monthlyChecks: 3000,
        monthlyCostCents: 0,
        selectedOption: "live",
      },
    ],
  ] as const)("prices flat rates: %s", (_label, providerId, selection, volume, expected) => {
    expect(estimate(providerId, selection, volume)).toMatchObject(expected);
  });

  it.each([
    [
      "auto plan, top 20, daily, 100 x 1",
      {},
      { ...hundredKeywords, depth: 20, frequency: "daily" },
      {
        exceedsLargestPlan: false,
        exceedsSelectedPlan: false,
        monthlyCostCents: 15000,
        selectedPlan: "production",
      },
    ],
    [
      "auto plan beyond the ladder, top 100, both devices, daily, 1000 x 20",
      {},
      { depth: 100, deviceCount: 2, frequency: "daily", keywordCount: 1000, locationCount: 20 },
      {
        exceedsLargestPlan: true,
        exceedsSelectedPlan: true,
        monthlyBillingUnits: 12000000,
        monthlyCostCents: 275000,
        selectedPlan: "infrastructure",
      },
    ],
    [
      "pinned free plan over its allowance, top 50, weekly, 100 x 1",
      { planKey: "free" },
      { ...hundredKeywords, depth: 50, frequency: "weekly" },
      {
        exceedsLargestPlan: false,
        exceedsSelectedPlan: true,
        monthlyBillingUnits: 2000,
        monthlyCostCents: 0,
        selectedPlan: "free",
      },
    ],
    [
      "pinned big data plan on a single check",
      { planKey: "bigdata" },
      { depth: 10, deviceCount: 1, frequency: "monthly", keywordCount: 1, locationCount: 1 },
      {
        effectiveCostPerCheckCents: 27500,
        exceedsSelectedPlan: false,
        monthlyCostCents: 27500,
        selectedPlan: "bigdata",
      },
    ],
  ] as const)("prices SerpApi plans: %s", (_label, selection, volume, expected) => {
    expect(estimate("serpapi", selection, volume)).toMatchObject(expected);
  });

  it("prices the configured-rate comparison at a unit rate", () => {
    expect(
      flatten(estimateCostAtUnitRate({ ...hundredKeywords, depth: 20, frequency: "daily" }, 0.5)),
    ).toMatchObject({ billingUnitsPerCheck: 1, monthlyChecks: 3000, monthlyCostCents: 1500 });
  });

  it("pins the adopted catalog pricing grid", () => {
    const rows = fullGrid();
    expect(rows).toHaveLength(1440);
    expect(createHash("sha256").update(JSON.stringify(rows)).digest("hex")).toBe(
      "be8dfdfb6726f983eea308adc290a27e3940e724caa0402708ae9417282d444a",
    );
  });

  it.each([
    // Each check adds one surcharge page to its result pages: 2, 3, 6 and 11 live pages.
    [10, { cron: 640, daily: 1200, monthly: 40, weekly: 160 }],
    [20, { cron: 960, daily: 1800, monthly: 60, weekly: 240 }],
    [50, { cron: 1920, daily: 3600, monthly: 120, weekly: 480 }],
    [100, { cron: 3520, daily: 6600, monthly: 220, weekly: 880 }],
  ] as const)("prices project schedules at top %s", (depth, expected) => {
    const monthly = (frequency: "daily" | "weekly" | "monthly") =>
      monthlyCostCentsFor({ ...hundredKeywords, depth, frequency }, dataForSeo);
    const exact = (value: number | null) => (value === null ? null : Number(value.toFixed(6)));
    expect({
      cron: exact(
        monthlyCostCentsFor(
          {
            ...hundredKeywords,
            cronExpression: "0 6 * * 1,4",
            depth,
            deviceCount: 2,
            frequency: "custom_cron",
          },
          dataForSeo,
        ),
      ),
      daily: exact(monthly("daily")),
      monthly: exact(monthly("monthly")),
      weekly: exact(monthly("weekly")),
    }).toEqual(expected);
  });

  it("keeps run, volume and delta helpers", () => {
    const volume = { depth: 100, deviceCount: 2, keywordCount: 250, locationCount: 3 } as const;
    expect(runCostCents([10, 20, 50, 100], dataForSeo)).toBe(4.4);
    expect(runCostCents([10, 20, 50, 100], { overrideCents: null, providerId: "serpapi" })).toBe(
      18,
    );
    expect(monthlyChecksFor({ ...volume, frequency: "daily" })).toBe(45000);
    expect(
      monthlyChecksFor({ ...volume, cronExpression: "0 6 * * 1,4", frequency: "custom_cron" }),
    ).toBe(12000);
    expect(
      frequencyDeltaCents({ ...hundredKeywords, depth: 50 }, "weekly", "daily", dataForSeo),
    ).toBe(3120);
  });

  it("round-trips every depth through the calculator link", () => {
    for (const depth of depths) {
      const href = buildCostCalculatorHref({
        depth,
        devices: ["desktop", "mobile"],
        flatOptionKey: "live",
        frequency: "daily",
        keywordCount: 100,
        locationCount: 2,
        providerId: "dataforseo",
      });
      expect(href).toBe(
        `/rank-tracking-cost-calculator?keywords=100&locations=2&devices=both&frequency=daily&depth=${depth}&provider=dataforseo&option=live`,
      );
      expect(calculatorInputOverridesFromSearchParams({ depth: String(depth) })).toEqual({ depth });
    }
    for (const depth of ["30", "0", "abc"]) {
      expect(calculatorInputOverridesFromSearchParams({ depth })).toBeUndefined();
    }
  });

  it("derives personalized defaults from a project prefill", () => {
    expect(
      defaultsFromPrefill({
        costPerCheckCents: 0.06,
        depth: 50,
        deviceCount: 2,
        devices: ["desktop", "mobile"],
        frequency: "weekly",
        keywordCount: 0,
        locationCount: 2,
        projectName: "Example",
        providerId: "dataforseo",
      }),
    ).toEqual({
      customCostPerCheckCents: 0.06,
      inputs: {
        depth: 50,
        devices: "both",
        flatOptionKey: "live",
        frequency: "weekly",
        keywordCount: 1,
        locationCount: 2,
        providerId: "dataforseo",
      },
      personalizedFrom: "Example",
    });
    expect(
      defaultsFromPrefill({
        costPerCheckCents: null,
        depth: 10,
        deviceCount: 1,
        devices: ["mobile"],
        frequency: "monthly",
        keywordCount: 12,
        locationCount: 1,
        projectName: "Example",
        providerId: "unknown",
      }),
    ).toEqual({
      inputs: {
        depth: 10,
        devices: "mobile",
        flatOptionKey: "live",
        frequency: "monthly",
        keywordCount: 12,
        locationCount: 1,
        providerId: "dataforseo",
      },
      personalizedFrom: "Example",
    });
  });
});
