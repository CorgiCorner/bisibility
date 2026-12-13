"use client";

import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { useTranslations } from "next-intl";
import type { FieldErrors, UseFormRegister, UseFormRegisterReturn } from "react-hook-form";
import { localizedRuleFieldError } from "./new-rule-condition-fields";

export function ConditionFields(
  props: Readonly<{
    changePctValue?: number | null;
    conditionType: NewRuleForm["conditionType"];
    errors: FieldErrors<NewRuleForm>;
    register: UseFormRegister<NewRuleForm>;
  }>,
) {
  return (
    <div className="min-w-0" data-alert-condition-slot="">
      <ConditionalField {...props} />
    </div>
  );
}

function ConditionalField({
  changePctValue,
  conditionType,
  errors,
  register,
}: Readonly<{
  changePctValue?: number | null;
  conditionType: NewRuleForm["conditionType"];
  errors: FieldErrors<NewRuleForm>;
  register: UseFormRegister<NewRuleForm>;
}>) {
  const t = useTranslations("projectAlerts.drawer");

  if (conditionType === "change_pct" || conditionType === "ctr_drop") {
    return (
      <NumberField
        error={localizedRuleFieldError(
          "changePct",
          errors.changePct,
          { changePctValue, conditionType },
          t,
        )}
        label={conditionType === "ctr_drop" ? t("ctrDrop") : t("changePct")}
        max={conditionType === "ctr_drop" ? 100 : undefined}
        register={register("changePct")}
        step={0.1}
      />
    );
  }
  if (conditionType === "threshold") {
    return (
      <NumberField
        error={localizedRuleFieldError("thresholdPosition", errors.thresholdPosition, {}, t)}
        label={t("thresholdPosition")}
        register={register("thresholdPosition")}
      />
    );
  }
  if (conditionType === "position_drop") {
    return (
      <NumberField
        error={localizedRuleFieldError("dropPositions", errors.dropPositions, {}, t)}
        label={t("dropPositions")}
        register={register("dropPositions")}
      />
    );
  }
  if (conditionType === "competitor_overtake") {
    return (
      <TextField
        error={localizedRuleFieldError("competitorDomain", errors.competitorDomain, {}, t)}
        label={t("competitorDomain")}
        register={register("competitorDomain")}
      />
    );
  }
  if (conditionType === "serp_feature") {
    return (
      <TextField
        error={localizedRuleFieldError("serpFeature", errors.serpFeature, {}, t)}
        label={t("serpFeature")}
        register={register("serpFeature")}
      />
    );
  }
  if (conditionType === "url_mismatch" || conditionType === "downtrend") {
    return null;
  }
  return (
    <NumberField
      error={localizedRuleFieldError("topN", errors.topN, {}, t)}
      label={t("topN")}
      register={register("topN")}
    />
  );
}

function NumberField({
  error,
  label,
  max,
  register,
  step = 1,
}: Readonly<{
  error?: string;
  label: string;
  max?: number;
  register: UseFormRegisterReturn;
  step?: number;
}>) {
  return (
    <FormField htmlFor={`alert-${register.name}`} label={label}>
      <Input
        id={`alert-${register.name}`}
        max={max}
        min={1}
        step={step}
        type="number"
        {...register}
      />
      {error ? <span className="text-ui-caption text-red-text">{error}</span> : null}
    </FormField>
  );
}

function TextField({
  error,
  label,
  register,
}: Readonly<{
  error?: string;
  label: string;
  register: UseFormRegisterReturn;
}>) {
  return (
    <FormField htmlFor={`alert-${register.name}`} label={label}>
      <Input id={`alert-${register.name}`} {...register} />
      {error ? <span className="text-ui-caption text-red-text">{error}</span> : null}
    </FormField>
  );
}
