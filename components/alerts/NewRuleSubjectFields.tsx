"use client";

import type { AiSearchDirection, AiSearchMetric } from "@/lib/alerts/ai-search-rule-params";
import type { AlertTargetOptions } from "@/lib/alerts/alert-data";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { AI_SEARCH_METRIC_CHANGE } from "@/lib/alerts/schema";
import type { UseFormReturn } from "react-hook-form";
import { NewRuleConditionSection } from "./NewRuleConditionSection";
import { ScopeFields } from "./NewRuleDrawerControls";
import { NewRuleMarketFields } from "./NewRuleMarketFields";

export function NewRuleSubjectFields({
  form,
  isEdit,
  onConditionChange,
  onChoiceChange,
  targets,
}: Readonly<{
  form: UseFormReturn<NewRuleForm>;
  isEdit: boolean;
  onChoiceChange: (metric: AiSearchMetric, direction: AiSearchDirection) => void;
  onConditionChange: (condition: NewRuleForm["conditionType"]) => void;
  targets: AlertTargetOptions;
}>) {
  const {
    formState: { errors },
    register,
    setValue,
    watch,
  } = form;
  const conditionType = watch("conditionType");

  return (
    <>
      {conditionType === AI_SEARCH_METRIC_CHANGE ? null : (
        <>
          <ScopeFields
            errors={errors}
            register={register}
            setValue={setValue}
            targetId={watch("targetIds")?.[0] ?? ""}
            targets={targets}
            targetType={watch("targetType")}
          />
          <NewRuleMarketFields
            marketIds={watch("marketIds")}
            markets={targets.markets}
            setValue={setValue}
          />
        </>
      )}
      <NewRuleConditionSection
        aiSearchRulesEnabled={targets.aiSearchRulesEnabled === true}
        competitors={targets.competitors}
        conditionType={conditionType}
        form={form}
        isEdit={isEdit}
        onChange={onConditionChange}
        onChoiceChange={onChoiceChange}
        properties={targets.aiSearchProperties ?? []}
        template={watch("template")}
      />
    </>
  );
}
