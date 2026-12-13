import {
  AI_SEARCH_METRIC_CHANGE,
  AI_SEARCH_RULE_DEFAULTS,
} from "@/lib/alerts/ai-search-rule-params";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import {
  alertConditionFields,
  alertConditionUsesField,
  SEARCH_PROPERTY_TARGET,
} from "@/lib/alerts/schema";
import type { useTranslations } from "next-intl";
import type { FieldErrors, UseFormSetValue } from "react-hook-form";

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

export function newRuleValidationMessage(
  invalid: FieldErrors<NewRuleForm>,
  isAiSearch: boolean,
  t: ReturnType<typeof useTranslations<"projectAlerts.drawer">>,
) {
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
  return Object.values(invalid).find((issue) => issue?.message)?.message ?? t("reviewFields");
}
