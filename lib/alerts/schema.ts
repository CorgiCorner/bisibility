import { normalizeDomain } from "@/lib/domains/normalize";
import { z } from "zod";
import {
  AI_SEARCH_METRIC_CHANGE,
  type AiSearchRuleParams,
  aiSearchRuleFields,
  aiSearchRuleParamsSchema,
  aiSearchRulePatchSchema,
  mergeAiSearchRuleInputs,
} from "./ai-search-rule-params";

export { AI_SEARCH_METRIC_CHANGE } from "./ai-search-rule-params";

import { alertSeverities } from "./severity";

export const ALERT_RULE_CTR_DROP_PERCENT_MAX = 100;
export const ALERT_RULE_ID_MAX_LENGTH = 120;
export const ALERT_RULE_ID_MIN_LENGTH = 1;
export const ALERT_RULE_NAME_MIN_LENGTH = 2;
export const ALERT_RULE_PERCENT_MAX = 1000;
export const ALERT_RULE_PERCENT_MIN = 0.1;
export const ALERT_RULE_RANK_MAX = 100;
export const ALERT_RULE_RANK_MIN = 1;
export const ALERT_RULE_TEXT_MAX_LENGTH = 120;
export const ALERT_RULE_TEXT_MIN_LENGTH = 1;
export const ANY_TRACKED_COMPETITOR = "*";

export const idSchema = z
  .string()
  .trim()
  .min(ALERT_RULE_ID_MIN_LENGTH)
  .max(ALERT_RULE_ID_MAX_LENGTH);
export const emptyToNull = (value: unknown) => (value === "" ? null : value);
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

export const alertConditionTypes = [
  "threshold",
  "change_pct",
  "ctr_drop",
  "position_drop",
  "downtrend",
  "enters_top_n",
  "exits_top_n",
  "competitor_overtake",
  "serp_feature",
  "url_mismatch",
] as const;

export const alertChannels = ["email", "slack", "webhook", "push"] as const;
export const alertTargetTypes = ["all", "keyword", "tag"] as const;

// Rules bound to one stored target key, such as a normalized Search Console property.
export const SEARCH_PROPERTY_TARGET = "search_property";

export type AlertConditionTypeInput =
  | (typeof alertConditionTypes)[number]
  | typeof AI_SEARCH_METRIC_CHANGE;
export const alertConditionFields = {
  changePct: ["change_pct", "ctr_drop", AI_SEARCH_METRIC_CHANGE],
  competitorDomain: ["competitor_overtake"],
  dropPositions: ["position_drop"],
  serpFeature: ["serp_feature"],
  thresholdPosition: ["threshold"],
  topN: ["enters_top_n", "exits_top_n"],
} satisfies Record<string, readonly AlertConditionTypeInput[]>;

export function alertConditionUsesField(
  condition: AlertConditionTypeInput,
  field: keyof typeof alertConditionFields,
) {
  return (alertConditionFields[field] as readonly AlertConditionTypeInput[]).includes(condition);
}

export type AlertChannelInput = (typeof alertChannels)[number];
export type AlertTargetTypeInput =
  | (typeof alertTargetTypes)[number]
  | typeof SEARCH_PROPERTY_TARGET;

const nullableRankNumber = z.preprocess(
  emptyToNull,
  z.coerce.number().int().min(ALERT_RULE_RANK_MIN).max(ALERT_RULE_RANK_MAX).nullable().optional(),
);

const nullablePercent = z.preprocess(
  emptyToNull,
  z.coerce.number().min(ALERT_RULE_PERCENT_MIN).max(ALERT_RULE_PERCENT_MAX).nullable().optional(),
);

const nullableText = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .min(ALERT_RULE_TEXT_MIN_LENGTH)
    .max(ALERT_RULE_TEXT_MAX_LENGTH)
    .nullable()
    .optional(),
);

const competitorDomainPattern =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const competitorAlertDomainSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .min(ALERT_RULE_TEXT_MIN_LENGTH, "Enter a competitor domain.")
    .max(ALERT_RULE_TEXT_MAX_LENGTH)
    .transform((value, ctx) => {
      if (value === ANY_TRACKED_COMPETITOR) return ANY_TRACKED_COMPETITOR;
      const domain = normalizeDomain(value);
      if (
        !domain ||
        !competitorDomainPattern.test(domain) ||
        domain.length > ALERT_RULE_TEXT_MAX_LENGTH
      ) {
        ctx.addIssue({ code: "custom", message: "Enter a competitor domain." });
        return z.NEVER;
      }
      return domain;
    })
    .nullable()
    .optional(),
);

export const alertRuleFormBaseSchema = z.object({
  channels: z.array(z.enum(alertChannels)).default([]),
  changePct: nullablePercent,
  competitorDomain: competitorAlertDomainSchema,
  conditionType: z.enum(alertConditionTypes),
  dropPositions: nullableRankNumber,
  enabled: z.coerce.boolean().default(true),
  name: z
    .string()
    .trim()
    .min(ALERT_RULE_NAME_MIN_LENGTH, "Name the rule.")
    .max(ALERT_RULE_TEXT_MAX_LENGTH),
  marketIds: z.array(idSchema).default([]),
  projectId: idSchema,
  // Omitted create input defaults to the actor; omitted update input preserves recipients.
  // An explicit empty array always means no recipients.
  recipientIds: z.array(idSchema).optional(),
  ruleId: z.preprocess(emptyToUndefined, idSchema.optional()),
  serpFeature: nullableText,
  severity: z.enum(alertSeverities).optional(),
  targetIds: z.array(idSchema).default([]),
  targetType: z.enum(alertTargetTypes).default("all"),
  thresholdPosition: nullableRankNumber,
  topN: nullableRankNumber,
});

export const appAlertRuleFormBaseSchema = alertRuleFormBaseSchema.extend({
  ...aiSearchRuleFields,
  conditionType: z.enum([...alertConditionTypes, AI_SEARCH_METRIC_CHANGE]),
  targetKey: z.string().trim().min(1).optional(),
  targetType: z.enum([...alertTargetTypes, SEARCH_PROPERTY_TARGET]).default("all"),
});

type AlertRuleRefinementInput = Omit<z.infer<typeof appAlertRuleFormBaseSchema>, "marketIds"> & {
  marketIds?: string[];
};

export function refineAlertRuleForm(value: AlertRuleRefinementInput, ctx: z.RefinementCtx) {
  if (
    (value.targetType === "keyword" || value.targetType === "tag") &&
    value.targetIds.length === 0
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Choose at least one target.",
      path: ["targetIds"],
    });
  }

  if (value.conditionType === "threshold" && !value.thresholdPosition) {
    ctx.addIssue({
      code: "custom",
      message: "Choose a threshold position.",
      path: ["thresholdPosition"],
    });
  }

  if (
    (value.conditionType === "change_pct" || value.conditionType === "ctr_drop") &&
    !value.changePct
  ) {
    ctx.addIssue({
      code: "custom",
      message:
        value.conditionType === "ctr_drop"
          ? "Choose a CTR drop percentage."
          : "Choose a percent change.",
      path: ["changePct"],
    });
  }

  if (
    value.conditionType === "ctr_drop" &&
    value.changePct &&
    value.changePct > ALERT_RULE_CTR_DROP_PERCENT_MAX
  ) {
    ctx.addIssue({
      code: "custom",
      message: "CTR drop percentage cannot exceed 100.",
      path: ["changePct"],
    });
  }

  if (value.conditionType === "position_drop" && !value.dropPositions) {
    ctx.addIssue({
      code: "custom",
      message: "Choose a position drop.",
      path: ["dropPositions"],
    });
  }

  if (
    (value.conditionType === "enters_top_n" || value.conditionType === "exits_top_n") &&
    !value.topN
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Choose the top-N boundary.",
      path: ["topN"],
    });
  }

  if (value.conditionType === "competitor_overtake" && !value.competitorDomain) {
    ctx.addIssue({
      code: "custom",
      message: "Enter a competitor domain.",
      path: ["competitorDomain"],
    });
  }

  if (value.conditionType === "serp_feature" && !value.serpFeature) {
    ctx.addIssue({
      code: "custom",
      message: "Enter a SERP feature.",
      path: ["serpFeature"],
    });
  }
}

export function refineAppAlertRuleForm(
  value: AlertRuleRefinementInput,
  ctx: z.RefinementCtx,
  mode: "form" | "create" | "patch" = "form",
) {
  refineAlertRuleForm(value, ctx);
  const isAi = value.conditionType === AI_SEARCH_METRIC_CHANGE;
  if (isAi !== (value.targetType === SEARCH_PROPERTY_TARGET) || isAi !== Boolean(value.targetKey)) {
    ctx.addIssue({
      code: "custom",
      path: ["targetKey"],
      message: "Choose an active website property.",
    });
  }
  if (!isAi) return;
  if (value.targetIds.length || value.marketIds?.length) {
    ctx.addIssue({
      code: "custom",
      path: ["targetKey"],
      message: "Choose only one website property.",
    });
  }
  const input = mode === "create" ? mergeAiSearchRuleInputs(value) : value;
  const schema = mode === "patch" ? aiSearchRulePatchSchema : aiSearchRuleParamsSchema;
  const params = schema.safeParse(input);
  if (!params.success) {
    for (const { path, message } of params.error.issues) {
      ctx.addIssue({ code: "custom", path, message });
    }
  }
}

export const alertRuleFormSchema = alertRuleFormBaseSchema.superRefine(refineAlertRuleForm);
export const alertRuleUpdateFormSchema = alertRuleFormBaseSchema
  .extend({
    // PATCH omission preserves market scope; an explicit empty array means All markets.
    marketIds: z.array(idSchema).optional(),
  })
  .superRefine(refineAlertRuleForm);

export const alertRuleToggleSchema = z.object({
  enabled: z.coerce.boolean(),
  projectId: idSchema,
  ruleId: idSchema,
});

export const alertRuleDeleteSchema = z.object({
  projectId: idSchema,
  ruleId: idSchema,
});

export const slackConnectionPlaceholderSchema = z.object({
  enabled: z.coerce.boolean().default(true),
  projectId: idSchema,
});

export type AlertRuleForm = z.infer<typeof appAlertRuleFormBaseSchema>;
export type AlertRuleUpdateForm = Omit<AlertRuleForm, "marketIds"> & { marketIds?: string[] };
export type AlertRuleToggleInput = z.infer<typeof alertRuleToggleSchema>;

export function normalizedAlertConditionFields(
  data: AlertRuleUpdateForm,
  stored?: Record<keyof AiSearchRuleParams, unknown>,
) {
  function field<K extends keyof typeof alertConditionFields>(key: K) {
    return alertConditionUsesField(data.conditionType, key) ? (data[key] ?? null) : null;
  }

  const storedParams = stored && {
    ...stored,
    changePct: stored.changePct === null ? null : Number(stored.changePct),
  };
  return {
    ...(data.conditionType === AI_SEARCH_METRIC_CHANGE
      ? aiSearchRuleParamsSchema.parse(mergeAiSearchRuleInputs(data, storedParams))
      : {
          changePct: field("changePct"),
          direction: null,
          metric: null,
          minVolume: null,
          windowDays: null,
        }),
    competitorDomain: field("competitorDomain"),
    dropPositions: field("dropPositions"),
    serpFeature: field("serpFeature"),
    thresholdPosition: field("thresholdPosition"),
    topN: field("topN"),
  };
}
