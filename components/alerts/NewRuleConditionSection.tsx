"use client";

import { FormField } from "@/components/ui/FieldLabel";
import { MenuSelect } from "@/components/ui/MenuSelect";
import type { AiSearchDirection, AiSearchMetric } from "@/lib/alerts/ai-search-rule-params";
import type { NewRuleForm, RuleTemplateId } from "@/lib/alerts/new-rule-data";
import { AI_SEARCH_METRIC_CHANGE } from "@/lib/alerts/schema";
import { ClockCountdownIcon as ClockCountdown } from "@phosphor-icons/react/dist/csr/ClockCountdown";
import { useTranslations } from "next-intl";
import type { UseFormReturn } from "react-hook-form";
import { AiSearchRuleFields } from "./AiSearchRuleFields";
import { ConditionFields, conditionOptions } from "./NewRuleDrawerControls";

type CompetitorOption = { domain: string; id: string; label: string };

type Props = {
  aiSearchRulesEnabled: boolean;
  competitors?: readonly CompetitorOption[];
  conditionType: NewRuleForm["conditionType"];
  form: UseFormReturn<NewRuleForm>;
  isEdit: boolean;
  onChange: (condition: NewRuleForm["conditionType"]) => void;
  onChoiceChange: (metric: AiSearchMetric, direction: AiSearchDirection) => void;
  properties: readonly string[];
  template: RuleTemplateId;
};

export function NewRuleConditionSection({
  aiSearchRulesEnabled,
  competitors,
  conditionType,
  form,
  isEdit,
  onChange,
  onChoiceChange,
  properties,
  template,
}: Readonly<Props>) {
  const t = useTranslations("projectAlerts.drawer");
  const isAiSearch = conditionType === AI_SEARCH_METRIC_CHANGE;
  const legacyOptions = conditionOptions(t);
  const {
    register,
    formState: { errors },
  } = form;
  return (
    <section className="grid gap-4">
      <input type="hidden" {...register("conditionType")} />
      <FormField htmlFor="alert-condition" label={t("condition")}>
        <MenuSelect
          id="alert-condition"
          size="input"
          ariaLabel={t("conditionAria")}
          disabled={isAiSearch && isEdit}
          onChange={(value) => onChange(value as NewRuleForm["conditionType"])}
          options={
            (!isEdit && aiSearchRulesEnabled) || isAiSearch
              ? [...legacyOptions, { label: t("aiSearch.title"), value: AI_SEARCH_METRIC_CHANGE }]
              : legacyOptions
          }
          value={conditionType}
        />
      </FormField>
      {isAiSearch ? (
        <AiSearchRuleFields form={form} onChoiceChange={onChoiceChange} properties={properties} />
      ) : (
        <ConditionFields
          changePctValue={form.watch("changePct")}
          competitorDomainValue={form.watch("competitorDomain")}
          competitors={competitors}
          conditionType={conditionType}
          errors={errors}
          onCompetitorDomainChange={(domain) =>
            form.setValue("competitorDomain", domain, { shouldDirty: true, shouldValidate: true })
          }
          register={register}
        />
      )}
      <div className="flex items-center gap-[7px] font-sans tabular-nums text-[11.5px] text-fg-muted">
        <ClockCountdown weight="regular" aria-hidden size={13} />
        {isAiSearch
          ? t("aiSearch.period")
          : t("evaluation", { mode: t("templateEvaluation", { template }) })}
      </div>
    </section>
  );
}
