"use client";

import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FieldLabel";
import { MenuMultiSelect, MenuSelect } from "@/components/ui/MenuSelect";
import type { AlertTargetOptions } from "@/lib/alerts/alert-data";
import type { NewRuleForm, RuleTemplateId } from "@/lib/alerts/new-rule-data";
import { ruleSeverityMeta, ruleTemplates } from "@/lib/alerts/new-rule-data";
import { useTranslations } from "next-intl";
import type { FieldErrors, UseFormRegister, UseFormSetValue } from "react-hook-form";
import { localizedRuleFieldError } from "./new-rule-condition-fields";

export { ConditionFields } from "./NewRuleConditionFields";

export function conditionOptions(t: ReturnType<typeof useTranslations<"projectAlerts.drawer">>) {
  return [
    { label: t("conditionPositionDrop"), value: "position_drop" },
    { label: t("conditionCtrDrop"), value: "ctr_drop" },
    { label: t("conditionDowntrend"), value: "downtrend" },
    { label: t("conditionExitsTopN"), value: "exits_top_n" },
    { label: t("conditionEntersTopN"), value: "enters_top_n" },
    { label: t("conditionThreshold"), value: "threshold" },
    { label: t("conditionChangePct"), value: "change_pct" },
    { label: t("conditionCompetitor"), value: "competitor_overtake" },
    { label: t("conditionSerpFeature"), value: "serp_feature" },
    { label: t("conditionUrlMismatch"), value: "url_mismatch" },
  ] as const;
}
export function TemplatePicker({
  selectedId,
  onSelect,
}: Readonly<{
  onSelect: (templateId: RuleTemplateId) => void;
  selectedId: RuleTemplateId;
}>) {
  const t = useTranslations("projectAlerts.drawer");

  return (
    <section>
      <div className="mb-[9px] font-sans tabular-nums text-[10px] uppercase tracking-[0.5px] text-fg-muted">
        {t("template")}
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(ruleTemplates).map(([id, item]) => {
          const templateId = id as RuleTemplateId;
          const active = selectedId === templateId;

          return (
            <Button
              className="gap-2"
              disabled={item.disabled}
              key={id}
              onClick={() => onSelect(templateId)}
              size="input"
              style={
                active
                  ? {
                      "--control-background-color": "var(--accent-soft)",
                      "--control-border-color": "var(--accent)",
                      "--control-color": "var(--accent-text)",
                    }
                  : undefined
              }
              type="button"
              variant="secondary"
            >
              <span
                className="h-[7px] w-[7px] rounded-full"
                style={{ backgroundColor: ruleSeverityMeta[item.severity].color }}
              />
              {t("templateLabel", { template: templateId })}
            </Button>
          );
        })}
      </div>
    </section>
  );
}

export function ScopeFields({
  errors,
  register,
  setValue,
  targetId,
  targets,
  targetType,
}: Readonly<{
  errors: FieldErrors<NewRuleForm>;
  register: UseFormRegister<NewRuleForm>;
  setValue: UseFormSetValue<NewRuleForm>;
  targetId: string;
  targets: AlertTargetOptions;
  targetType: NewRuleForm["targetType"];
}>) {
  const t = useTranslations("projectAlerts.drawer");
  const targetError = localizedRuleFieldError("targetIds", errors.targetIds, {}, t);
  const scopeOptions = [
    { label: t("scopeAll"), value: "all" },
    { label: t("scopeKeyword"), value: "keyword" },
    { label: t("scopeTag"), value: "tag" },
  ] as const;
  const targetChoices = targetType === "tag" ? targets.tags : targets.keywords;
  const targetOptions = [
    { label: t("chooseTarget"), value: "" },
    ...targetChoices.map((target) => ({ label: target.label, value: target.id })),
  ];

  function updateTargetType(value: NewRuleForm["targetType"]) {
    setValue("targetType", value, { shouldDirty: true, shouldValidate: true });
    setValue("targetIds", [], { shouldDirty: true, shouldValidate: true });
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField
        className={`self-start sm:row-start-1 ${targetType === "all" ? "sm:col-span-2" : ""}`}
        htmlFor="alert-rule-scope"
        label={t("scope")}
      >
        <input type="hidden" {...register("targetType")} />
        <MenuSelect
          ariaLabel={t("scope")}
          id="alert-rule-scope"
          onChange={(value) => updateTargetType(value as NewRuleForm["targetType"])}
          options={scopeOptions}
          size="input"
          value={targetType}
        />
      </FormField>
      <div
        className={`min-w-0 sm:col-start-2 sm:row-start-1 ${targetType === "all" ? "pointer-events-none" : ""}`}
        data-alert-target-slot=""
      >
        {targetType !== "all" ? (
          <FormField htmlFor="alert-rule-target" label={t("target")}>
            <MenuSelect
              ariaDescribedBy={targetError ? "alert-rule-target-error" : undefined}
              ariaInvalid={Boolean(targetError)}
              ariaLabel={t("target")}
              id="alert-rule-target"
              onChange={(value) =>
                setValue("targetIds", value ? [value] : [], {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
              options={targetOptions}
              size="input"
              value={targetId}
            />
            {targetError ? (
              <span className="text-ui-caption text-red-text" id="alert-rule-target-error">
                {targetError}
              </span>
            ) : null}
          </FormField>
        ) : null}
      </div>
    </div>
  );
}

export function RecipientFields({
  recipientIds,
  setValue,
  targets,
}: Readonly<{
  recipientIds: string[];
  setValue: UseFormSetValue<NewRuleForm>;
  targets: AlertTargetOptions;
}>) {
  const t = useTranslations("projectAlerts.drawer");

  return (
    <FormField className="mt-3" htmlFor="alert-rule-recipients" label={t("recipients")}>
      <MenuMultiSelect
        ariaLabel={t("recipientsAria")}
        id="alert-rule-recipients"
        minSelected={0}
        onChange={(values) =>
          setValue("recipientIds", values, { shouldDirty: true, shouldValidate: true })
        }
        options={targets.members.map((member) => ({ label: member.label, value: member.id }))}
        placeholder={t("creatorDefault")}
        searchable
        size="input"
        values={recipientIds}
      />
    </FormField>
  );
}
