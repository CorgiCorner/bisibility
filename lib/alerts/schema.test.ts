import { alertCreateInput, alertUpdateInput } from "@/lib/api/alert-input";
import { describe, expect, it } from "vitest";
import { newRuleSchema, ruleTemplates } from "./new-rule-data";
import { ALERT_RULE_TEXT_MAX_LENGTH, alertRuleUpdateFormSchema } from "./schema";
import { alertRuleFormServerSchema } from "./schema.server";

const ctrRule = {
  channels: [],
  changePct: 20,
  competitorDomain: null,
  conditionType: "ctr_drop",
  dropPositions: null,
  enabled: true,
  name: "CTR drop",
  projectId: "prj_a00000000000000000000000",
  serpFeature: null,
  severity: "warning",
  targetIds: [],
  targetType: "all",
  template: "ctr",
  thresholdPosition: null,
  topN: null,
} as const;

describe("CTR drop alert schema", () => {
  it("accepts the empty hidden rule id used when creating a rule", () => {
    const result = newRuleSchema.safeParse({ ...ctrRule, ruleId: "" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.ruleId).toBeUndefined();
    }
  });

  it("accepts a rule request public ID and rejects other identities", () => {
    expect(
      alertRuleFormServerSchema.safeParse({ ...ctrRule, requestId: "alr_a00000000000000000000000" })
        .success,
    ).toBe(true);
    expect(
      alertRuleFormServerSchema.safeParse({ ...ctrRule, requestId: "prj_a00000000000000000000000" })
        .success,
    ).toBe(false);
  });

  it("keeps action request identity out of the REST create input", () => {
    const parsed = alertCreateInput.parse({
      ...ctrRule,
      requestId: "alr_a00000000000000000000000",
    });
    expect(parsed).not.toHaveProperty("requestId");
  });

  it("accepts slack as a delivery channel for the API-only preview", () => {
    const uiResult = newRuleSchema.safeParse({ ...ctrRule, channels: ["slack"] });
    const serverResult = alertRuleFormServerSchema.safeParse({ ...ctrRule, channels: ["slack"] });

    expect(uiResult.success).toBe(true);
    if (uiResult.success) {
      expect(uiResult.data.channels).toEqual(["slack"]);
    }
    expect(serverResult.success).toBe(true);
    if (serverResult.success) {
      expect(serverResult.data.channels).toEqual(["slack"]);
    }
  });

  it("accepts the template defaults in both drawer and server schemas", () => {
    expect(ruleTemplates.ctr.defaults).toMatchObject({ changePct: 20, conditionType: "ctr_drop" });
    expect(newRuleSchema.safeParse(ctrRule).success).toBe(true);
    expect(alertRuleFormServerSchema.safeParse(ctrRule).success).toBe(true);
  });

  it("explains that stored Search Console data depends on traffic sync", () => {
    expect(ruleTemplates.ctr.evalMode).toContain("~3-day lag");
    expect(ruleTemplates.ctr.preview).toContain("requires traffic sync");
    expect(ruleTemplates.ctr.preview).toContain("connected GSC account");
  });

  it("requires a positive CTR drop percentage no greater than 100", () => {
    for (const changePct of [null, 101]) {
      const result = newRuleSchema.safeParse({ ...ctrRule, changePct });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === "changePct")).toBe(true);
      }
    }
  });
});

describe("alert market scope schema", () => {
  it("defaults omitted create markets to All markets", () => {
    const result = alertRuleFormServerSchema.parse(ctrRule);

    expect(result.marketIds).toEqual([]);
  });

  it("preserves omitted PATCH markets but retains an explicit All markets set", () => {
    const omitted = alertRuleUpdateFormSchema.parse(ctrRule);
    const explicit = alertRuleUpdateFormSchema.parse({ ...ctrRule, marketIds: [] });

    expect(omitted.marketIds).toBeUndefined();
    expect(explicit.marketIds).toEqual([]);
  });

  it("accepts only project-market public IDs", () => {
    expect(
      alertRuleFormServerSchema.safeParse({
        ...ctrRule,
        marketIds: ["pmkt_a00000000000000000000000"],
      }).success,
    ).toBe(true);
    expect(
      alertRuleFormServerSchema.safeParse({
        ...ctrRule,
        marketIds: ["kw_a00000000000000000000000"],
      }).success,
    ).toBe(false);
  });
});

describe("app-only AI Search rule schema", () => {
  const input = {
    name: "AI Search drop",
    projectId: "prj_a00000000000000000000000",
    conditionType: "ai_search_metric_change",
    targetType: "search_property",
    targetKey: "sc-domain:example.com",
  };

  it("accepts the app rule and leaves both REST input schemas unchanged", () => {
    expect(alertRuleFormServerSchema.safeParse(input).success).toBe(true);
    expect(alertCreateInput.safeParse(input).success).toBe(false);
    expect(alertUpdateInput.safeParse(input).success).toBe(false);
  });

  it("accepts a 1000% CTR rise and a zero volume floor", () => {
    expect(
      alertRuleFormServerSchema.safeParse({
        ...input,
        metric: "ctr",
        direction: "rise",
        changePct: 1000,
        minVolume: "0",
        windowDays: 28,
      }),
    ).toMatchObject({ success: true, data: { minVolume: 0 } });
  });

  it.each([
    { targetType: "all" },
    { targetKey: undefined },
    { conditionType: "downtrend" },
    { changePct: 100.1 },
    { changePct: 101 },
    { changePct: 10.5 },
    { changePct: null },
    { direction: null },
    { metric: null },
    { windowDays: null },
    { minVolume: null },
    { direction: "rise", changePct: 1001 },
    { changePct: 0.5 },
    { metric: "position" },
    { direction: "sideways" },
    { windowDays: 14 },
    { minVolume: -1 },
    { minVolume: 1_000_001 },
    { minVolume: 1.5 },
    { marketIds: ["pmkt_a00000000000000000000000"] },
    { targetIds: ["kw_a00000000000000000000000"] },
  ])("rejects mismatched AI Search input %j", (overrides) => {
    expect(alertRuleFormServerSchema.safeParse({ ...input, ...overrides }).success).toBe(false);
  });
});

describe("competitor overtake domain schema", () => {
  const base = {
    ...ctrRule,
    changePct: null,
    conditionType: "competitor_overtake" as const,
    template: "competitor" as const,
  };

  it("canonicalizes domains, preserves wildcard '*', respects length bounds, and rejects invalid text", () => {
    expect(
      alertRuleFormServerSchema.parse({
        ...base,
        competitorDomain: "https://www.RIVAL.com/pricing",
      }).competitorDomain,
    ).toBe("rival.com");
    expect(
      alertRuleFormServerSchema.parse({ ...base, competitorDomain: "rival.com." }).competitorDomain,
    ).toBe("rival.com");
    expect(
      alertRuleFormServerSchema.parse({ ...base, competitorDomain: " * " }).competitorDomain,
    ).toBe("*");

    const maxValidDomain = `${"a".repeat(55)}.${"b".repeat(52)}.example.com`;
    expect(maxValidDomain.length).toBe(120);
    expect(
      alertRuleFormServerSchema.parse({ ...base, competitorDomain: maxValidDomain })
        .competitorDomain,
    ).toBe(maxValidDomain);

    const tooLongDomain = `${"a".repeat(60)}.${"b".repeat(60)}.example.com`;
    expect(
      alertRuleFormServerSchema.safeParse({ ...base, competitorDomain: tooLongDomain }).success,
    ).toBe(false);

    const expandingIdn = `${"ü".repeat(52)}.${"ä".repeat(52)}.example.com`;
    expect(expandingIdn.length).toBeLessThan(ALERT_RULE_TEXT_MAX_LENGTH);
    expect(
      alertRuleFormServerSchema.safeParse({ ...base, competitorDomain: expandingIdn }).success,
    ).toBe(false);

    expect(
      alertRuleFormServerSchema.safeParse({ ...base, competitorDomain: "bad domain" }).success,
    ).toBe(false);
  });
});
