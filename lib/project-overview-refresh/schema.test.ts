import { describe, expect, it } from "vitest";
import {
  cadenceIntervalMs,
  DEFAULT_OVERVIEW_REFRESH_POLICY,
  estimateMonthlyOverviewCostCents,
  estimatePolicyHostedCostCents,
  resolveDomainOverviewScheduleMode,
} from "./schema";

describe("resolveDomainOverviewScheduleMode", () => {
  it("resolves OSS inherit as off and allows opt-in daily/weekly/monthly via project provider", () => {
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "inherit",
        isCloud: false,
        isVerified: false,
        isPaid: false,
        policy: DEFAULT_OVERVIEW_REFRESH_POLICY,
      }),
    ).toEqual({ effectiveCadence: "off", funding: "off", includedCadence: "off" });

    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "daily",
        isCloud: false,
        isVerified: false,
        isPaid: false,
        policy: DEFAULT_OVERVIEW_REFRESH_POLICY,
      }),
    ).toEqual({
      effectiveCadence: "daily",
      funding: "project_provider",
      includedCadence: "off",
    });
  });

  it("defaults Cloud verified Free projects to monthly and Paid to weekly or daily", () => {
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "inherit",
        isCloud: true,
        isVerified: true,
        isPaid: false,
        policy: DEFAULT_OVERVIEW_REFRESH_POLICY,
      }),
    ).toEqual({
      effectiveCadence: "monthly",
      funding: "plan_included",
      includedCadence: "monthly",
    });

    const dailyPaidPolicy = {
      ...DEFAULT_OVERVIEW_REFRESH_POLICY,
      cloudPaidVerifiedCadence: "daily" as const,
    };
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "inherit",
        isCloud: true,
        isVerified: true,
        isPaid: true,
        policy: dailyPaidPolicy,
      }),
    ).toEqual({
      effectiveCadence: "daily",
      funding: "plan_included",
      includedCadence: "daily",
    });
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "weekly",
        isCloud: true,
        isVerified: true,
        isPaid: true,
        policy: dailyPaidPolicy,
      }),
    ).toEqual({
      effectiveCadence: "weekly",
      funding: "plan_included",
      includedCadence: "daily",
    });
  });

  it("uses project provider only when upgrading Free verified domain above included cadence", () => {
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "daily",
        isCloud: true,
        isVerified: true,
        isPaid: false,
        policy: DEFAULT_OVERVIEW_REFRESH_POLICY,
      }),
    ).toEqual({
      effectiveCadence: "daily",
      funding: "project_provider",
      includedCadence: "monthly",
    });
  });

  it("falls back to included cadence when project opt-in is disabled by policy", () => {
    const policy = { ...DEFAULT_OVERVIEW_REFRESH_POLICY, allowProjectOptIn: false };
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "weekly",
        isCloud: true,
        isVerified: true,
        isPaid: false,
        policy,
      }),
    ).toEqual({
      effectiveCadence: "monthly",
      funding: "plan_included",
      includedCadence: "monthly",
    });
    expect(
      resolveDomainOverviewScheduleMode({
        cadence: "weekly",
        isCloud: false,
        isVerified: false,
        isPaid: false,
        policy,
      }),
    ).toEqual({
      effectiveCadence: "off",
      funding: "off",
      includedCadence: "off",
    });
  });
});

describe("cadenceIntervalMs and cost estimators", () => {
  it("computes 24h interval for daily cadence and policy cost estimates", () => {
    expect(cadenceIntervalMs("daily")).toBe(24 * 60 * 60 * 1000);
    expect(
      estimatePolicyHostedCostCents({
        ...DEFAULT_OVERVIEW_REFRESH_POLICY,
        cloudPaidVerifiedCadence: "daily",
      }),
    ).toEqual({
      unitCostCents: 1.2,
      freeRunsPerMonth: 1,
      freeMonthlyPerProjectCents: 1.2,
      paidRunsPerMonth: 30,
      paidMonthlyPerProjectCents: 36,
      ownerDailyCapMaxCents: 6,
      ownerMonthlyCapMaxCents: 180,
    });
    expect(
      estimatePolicyHostedCostCents({
        ...DEFAULT_OVERVIEW_REFRESH_POLICY,
        enabled: false,
      }),
    ).toMatchObject({
      freeMonthlyPerProjectCents: 0,
      paidMonthlyPerProjectCents: 0,
      ownerDailyCapMaxCents: 0,
      ownerMonthlyCapMaxCents: 0,
    });
  });

  it("keeps plan-included Domain Overview and Site Audit at $0 while costing opt-in runs", () => {
    expect(
      estimateMonthlyOverviewCostCents({
        domainOverviewFunding: "plan_included",
        domainOverviewCadence: "daily",
        backlinksCadence: "off",
      }),
    ).toEqual({
      domainOverviewMonthlyCents: 0,
      backlinksMonthlyCents: 0,
      siteAuditMonthlyCents: 0,
      totalMonthlyCents: 0,
    });

    expect(
      estimateMonthlyOverviewCostCents({
        domainOverviewFunding: "project_provider",
        domainOverviewCadence: "daily",
        backlinksCadence: "monthly",
      }),
    ).toEqual({
      domainOverviewMonthlyCents: 36,
      backlinksMonthlyCents: 5,
      siteAuditMonthlyCents: 0,
      totalMonthlyCents: 41,
    });
  });
});
