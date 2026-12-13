import {
  AI_SEARCH_METRIC_CHANGE,
  AI_SEARCH_RULE_DEFAULTS,
} from "@/lib/alerts/ai-search-rule-params";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import {
  ALERT_RULE_CTR_DROP_PERCENT_MAX,
  ALERT_RULE_PERCENT_MAX,
  ALERT_RULE_PERCENT_MIN,
  ALERT_RULE_RANK_MAX,
  ALERT_RULE_RANK_MIN,
  alertConditionFields,
  alertConditionUsesField,
  SEARCH_PROPERTY_TARGET,
} from "@/lib/alerts/schema";
import type { useTranslations } from "next-intl";
import type { FieldErrors, UseFormSetValue } from "react-hook-form";

export type RuleDrawerTranslator = ReturnType<typeof useTranslations<"projectAlerts.drawer">>;
export type RuleValidationField =
  | "changePct"
  | "competitorDomain"
  | "dropPositions"
  | "name"
  | "serpFeature"
  | "targetIds"
  | "thresholdPosition"
  | "topN";

export function clearAiSearchFields(setValue: UseFormSetValue<NewRuleForm>) {
  const dirty = { shouldDirty: true };
  setValue("targetKey", undefined, dirty);
  setValue("metric", undefined, dirty);
  setValue("direction", undefined, dirty);
  setValue("windowDays", undefined, dirty);
  setValue("minVolume", undefined, dirty);
}

export function changeNewRuleCondition(
  setValue: UseFormSetValue<NewRuleForm>,
  value: NewRuleForm["conditionType"],
  wasAiSearch: boolean,
  properties: readonly string[],
  onAiSearchDefaults: () => void,
) {
  const validate = { shouldDirty: true, shouldValidate: true };
  for (const field of Object.keys(alertConditionFields) as (keyof typeof alertConditionFields)[]) {
    if (!alertConditionUsesField(value, field)) setValue(field, null, validate);
  }
  if (value === AI_SEARCH_METRIC_CHANGE) {
    onAiSearchDefaults();
    setValue("windowDays", AI_SEARCH_RULE_DEFAULTS.windowDays, validate);
    setValue("minVolume", AI_SEARCH_RULE_DEFAULTS.minVolume, validate);
    setValue("targetType", SEARCH_PROPERTY_TARGET, validate);
    setValue("targetIds", [], validate);
    setValue("marketIds", [], validate);
    setValue("targetKey", properties.length === 1 ? properties[0] : undefined, validate);
    setValue("changePct", AI_SEARCH_RULE_DEFAULTS.changePct, validate);
  } else if (wasAiSearch) {
    setValue("targetType", "all", validate);
    clearAiSearchFields(setValue);
  }
  setValue("conditionType", value, validate);
}

const VALIDATION_FIELD_ORDER: readonly RuleValidationField[] = [
  "name",
  "targetIds",
  "dropPositions",
  "topN",
  "thresholdPosition",
  "changePct",
  "competitorDomain",
  "serpFeature",
];

function isNumericBoundsError(type: string | undefined) {
  return type === "too_small" || type === "too_big" || type === "invalid_type";
}

export function localizedRuleFieldError(
  field: RuleValidationField,
  error: { type?: string } | undefined,
  options: {
    changePctValue?: number | null;
    conditionType?: NewRuleForm["conditionType"];
  },
  t: RuleDrawerTranslator,
): string | undefined {
  if (!error) return undefined;
  switch (field) {
    case "name":
      return t("errors.name");
    case "targetIds":
      return t("errors.target");
    case "competitorDomain":
      return t("errors.competitorDomain");
    case "serpFeature":
      return t("errors.serpFeature");
    case "thresholdPosition":
    case "dropPositions":
    case "topN": {
      if (isNumericBoundsError(error.type)) {
        return t("errors.rankRange", { min: ALERT_RULE_RANK_MIN, max: ALERT_RULE_RANK_MAX });
      }
      return t(`errors.${field}`);
    }
    case "changePct": {
      const isCtr = options.conditionType === "ctr_drop";
      if (isNumericBoundsError(error.type)) {
        return t("errors.percentRange", {
          min: ALERT_RULE_PERCENT_MIN,
          max: isCtr ? ALERT_RULE_CTR_DROP_PERCENT_MAX : ALERT_RULE_PERCENT_MAX,
        });
      }
      if (isCtr) {
        const numeric = Number(options.changePctValue);
        if (Number.isFinite(numeric) && numeric > ALERT_RULE_CTR_DROP_PERCENT_MAX) {
          return t("errors.ctrDropMax");
        }
        return t("errors.ctrDrop");
      }
      return t("errors.changePct");
    }
  }
}

export function newRuleValidationMessage(
  invalid: FieldErrors<NewRuleForm>,
  t: RuleDrawerTranslator,
  values?: Pick<NewRuleForm, "changePct" | "conditionType">,
) {
  const conditionType = values?.conditionType;
  const isAiSearch = conditionType === AI_SEARCH_METRIC_CHANGE;
  if (invalid.targetKey) return t("aiSearch.activePropertyRequired");
  if (
    invalid.metric ||
    invalid.direction ||
    invalid.windowDays ||
    invalid.minVolume ||
    (isAiSearch && invalid.changePct)
  ) {
    return t("reviewFields");
  }
  for (const field of VALIDATION_FIELD_ORDER) {
    const issue = invalid[field];
    if (issue) {
      const message = localizedRuleFieldError(
        field,
        issue,
        { changePctValue: values?.changePct, conditionType },
        t,
      );
      if (message) return message;
    }
  }
  return t("reviewFields");
}
