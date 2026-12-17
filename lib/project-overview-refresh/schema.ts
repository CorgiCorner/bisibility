import { z } from "zod";

export const OVERVIEW_CADENCES = ["off", "daily", "weekly", "monthly"] as const;
export type OverviewCadence = (typeof OVERVIEW_CADENCES)[number];

export const PROJECT_DOMAIN_OVERVIEW_CADENCES = [
  "inherit",
  "off",
  "daily",
  "weekly",
  "monthly",
] as const;
export type ProjectDomainOverviewCadence = (typeof PROJECT_DOMAIN_OVERVIEW_CADENCES)[number];

export const PROJECT_BACKLINKS_CADENCES = ["off", "monthly"] as const;
export type ProjectBacklinksCadence = (typeof PROJECT_BACKLINKS_CADENCES)[number];

export const SITE_AUDIT_CADENCES = ["off", "weekly", "monthly"] as const;
export type SiteAuditCadence = (typeof SITE_AUDIT_CADENCES)[number];

export const overviewCadenceSchema = z.enum(OVERVIEW_CADENCES);
export const projectDomainOverviewCadenceSchema = z.enum(PROJECT_DOMAIN_OVERVIEW_CADENCES);
export const projectBacklinksCadenceSchema = z.enum(PROJECT_BACKLINKS_CADENCES);
export const siteAuditCadenceSchema = z.enum(SITE_AUDIT_CADENCES);

/** List price from `@usagekit/providers` DataForSEO `domain_rank_overview.live` ($0.012 / call). */
export const DOMAIN_OVERVIEW_UNIT_COST_CENTS = 1.2;

export const overviewRefreshPolicySchema = z.object({
  enabled: z.boolean(),
  allowProjectOptIn: z.boolean(),
  cloudFreeVerifiedCadence: overviewCadenceSchema,
  cloudPaidVerifiedCadence: overviewCadenceSchema,
  cloudOwnerDailyCap: z.number().int().min(1).max(50),
  defaultSiteAuditMaxPages: z.number().int().min(5).max(20_000),
});

export type OverviewRefreshPolicy = z.infer<typeof overviewRefreshPolicySchema>;

export const DEFAULT_OVERVIEW_REFRESH_POLICY: OverviewRefreshPolicy = {
  enabled: true,
  allowProjectOptIn: true,
  cloudFreeVerifiedCadence: "monthly",
  cloudPaidVerifiedCadence: "weekly",
  cloudOwnerDailyCap: 5,
  defaultSiteAuditMaxPages: 25,
};

export const projectOverviewScheduleInputSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  domainOverviewCadence: projectDomainOverviewCadenceSchema,
  backlinksCadence: projectBacklinksCadenceSchema,
  siteAuditCadence: siteAuditCadenceSchema,
  siteAuditMaxPages: z.number().int().min(5).max(20_000).nullable(),
});

export type ProjectOverviewScheduleInput = z.infer<typeof projectOverviewScheduleInputSchema>;

export type DomainOverviewScheduleResolution = {
  effectiveCadence: OverviewCadence;
  funding: "plan_included" | "project_provider" | "off";
  includedCadence: OverviewCadence;
};

const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;
const WEEKLY_INTERVAL_MS = 7 * DAILY_INTERVAL_MS;
const MONTHLY_INTERVAL_MS = 30 * DAILY_INTERVAL_MS;

const CADENCE_RANK: Record<OverviewCadence, number> = {
  off: 0,
  monthly: 1,
  weekly: 2,
  daily: 3,
};

const RUNS_PER_MONTH: Record<OverviewCadence, number> = {
  off: 0,
  monthly: 1,
  weekly: 4,
  daily: 30,
};

export function cadenceIntervalMs(cadence: OverviewCadence): number | null {
  if (cadence === "daily") return DAILY_INTERVAL_MS;
  if (cadence === "weekly") return WEEKLY_INTERVAL_MS;
  if (cadence === "monthly") return MONTHLY_INTERVAL_MS;
  return null;
}

export function overviewRunsPerMonth(cadence: OverviewCadence): number {
  return RUNS_PER_MONTH[cadence];
}

export function resolveDomainOverviewScheduleMode(input: {
  cadence: ProjectDomainOverviewCadence;
  isCloud: boolean;
  isVerified: boolean;
  isPaid: boolean;
  policy: OverviewRefreshPolicy;
}): DomainOverviewScheduleResolution {
  const { cadence, isCloud, isVerified, isPaid, policy } = input;
  if (!policy.enabled) {
    return { effectiveCadence: "off", funding: "off", includedCadence: "off" };
  }
  const includedCadence: OverviewCadence =
    isCloud && isVerified
      ? isPaid
        ? policy.cloudPaidVerifiedCadence
        : policy.cloudFreeVerifiedCadence
      : "off";

  if (cadence === "off") {
    return { effectiveCadence: "off", funding: "off", includedCadence };
  }
  if (cadence === "inherit") {
    return {
      effectiveCadence: includedCadence,
      funding: includedCadence === "off" ? "off" : "plan_included",
      includedCadence,
    };
  }
  if (includedCadence !== "off" && CADENCE_RANK[cadence] <= CADENCE_RANK[includedCadence]) {
    return {
      effectiveCadence: cadence,
      funding: "plan_included",
      includedCadence,
    };
  }
  if (policy.allowProjectOptIn) {
    return {
      effectiveCadence: cadence,
      funding: "project_provider",
      includedCadence,
    };
  }
  return includedCadence !== "off"
    ? { effectiveCadence: includedCadence, funding: "plan_included", includedCadence }
    : { effectiveCadence: "off", funding: "off", includedCadence };
}

export function estimatePolicyHostedCostCents(policy: OverviewRefreshPolicy): {
  unitCostCents: number;
  freeRunsPerMonth: number;
  freeMonthlyPerProjectCents: number;
  paidRunsPerMonth: number;
  paidMonthlyPerProjectCents: number;
  ownerDailyCapMaxCents: number;
  ownerMonthlyCapMaxCents: number;
} {
  const unitCostCents = DOMAIN_OVERVIEW_UNIT_COST_CENTS;
  if (!policy.enabled) {
    return {
      unitCostCents,
      freeRunsPerMonth: 0,
      freeMonthlyPerProjectCents: 0,
      paidRunsPerMonth: 0,
      paidMonthlyPerProjectCents: 0,
      ownerDailyCapMaxCents: 0,
      ownerMonthlyCapMaxCents: 0,
    };
  }
  const freeRunsPerMonth = overviewRunsPerMonth(policy.cloudFreeVerifiedCadence);
  const paidRunsPerMonth = overviewRunsPerMonth(policy.cloudPaidVerifiedCadence);
  const ownerDailyCapMaxCents = Number((policy.cloudOwnerDailyCap * unitCostCents).toFixed(1));
  return {
    unitCostCents,
    freeRunsPerMonth,
    freeMonthlyPerProjectCents: Number((freeRunsPerMonth * unitCostCents).toFixed(1)),
    paidRunsPerMonth,
    paidMonthlyPerProjectCents: Number((paidRunsPerMonth * unitCostCents).toFixed(1)),
    ownerDailyCapMaxCents,
    ownerMonthlyCapMaxCents: Number((ownerDailyCapMaxCents * 30).toFixed(1)),
  };
}

/** Conservative monthly estimate in US cents for transparent opt-in cost previews. */
export function estimateMonthlyOverviewCostCents(input: {
  domainOverviewFunding: "plan_included" | "project_provider" | "off";
  domainOverviewCadence: OverviewCadence;
  backlinksCadence: ProjectBacklinksCadence;
}): {
  domainOverviewMonthlyCents: number;
  backlinksMonthlyCents: number;
  siteAuditMonthlyCents: number;
  totalMonthlyCents: number;
} {
  const domainOverviewMonthlyCents =
    input.domainOverviewFunding !== "project_provider"
      ? 0
      : Math.round(
          overviewRunsPerMonth(input.domainOverviewCadence) * DOMAIN_OVERVIEW_UNIT_COST_CENTS,
        );
  const backlinksMonthlyCents = input.backlinksCadence === "monthly" ? 5 : 0;
  return {
    domainOverviewMonthlyCents,
    backlinksMonthlyCents,
    siteAuditMonthlyCents: 0,
    totalMonthlyCents: domainOverviewMonthlyCents + backlinksMonthlyCents,
  };
}
