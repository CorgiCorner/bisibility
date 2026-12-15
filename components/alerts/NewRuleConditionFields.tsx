"use client";

import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import { MenuSelect } from "@/components/ui/MenuSelect";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { ANY_TRACKED_COMPETITOR } from "@/lib/alerts/schema";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { FieldErrors, UseFormRegister, UseFormRegisterReturn } from "react-hook-form";
import { localizedRuleFieldError } from "./new-rule-condition-fields";

type CompetitorOption = { domain: string; id: string; label: string };

export function ConditionFields(
  props: Readonly<{
    changePctValue?: number | null;
    competitorDomainValue?: string | null;
    competitors?: readonly CompetitorOption[];
    conditionType: NewRuleForm["conditionType"];
    errors: FieldErrors<NewRuleForm>;
    onCompetitorDomainChange?: (domain: string) => void;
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
  competitorDomainValue,
  competitors = [],
  conditionType,
  errors,
  onCompetitorDomainChange,
  register,
}: Readonly<{
  changePctValue?: number | null;
  competitorDomainValue?: string | null;
  competitors?: readonly CompetitorOption[];
  conditionType: NewRuleForm["conditionType"];
  errors: FieldErrors<NewRuleForm>;
  onCompetitorDomainChange?: (domain: string) => void;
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
      <CompetitorOvertakeField
        competitors={competitors}
        error={localizedRuleFieldError("competitorDomain", errors.competitorDomain, {}, t)}
        onChange={onCompetitorDomainChange}
        register={register("competitorDomain")}
        value={competitorDomainValue}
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

const CUSTOM_COMPETITOR_OPTION = "__custom__";

function CompetitorOvertakeField({
  competitors,
  error,
  onChange,
  register,
  value,
}: Readonly<{
  competitors: readonly CompetitorOption[];
  error?: string;
  onChange?: (domain: string) => void;
  register: UseFormRegisterReturn;
  value?: string | null;
}>) {
  const t = useTranslations("projectAlerts.drawer");
  const normalizedValue = value?.trim() ?? "";
  const matchedOption = competitors.find(
    (competitor) => competitor.domain.toLowerCase() === normalizedValue.toLowerCase(),
  );
  const [customSelected, setCustomSelected] = useState(() =>
    Boolean(normalizedValue && normalizedValue !== ANY_TRACKED_COMPETITOR && !matchedOption),
  );

  if (competitors.length === 0 || !onChange) {
    return <TextField error={error} label={t("competitorDomain")} register={register} />;
  }

  const showCustomInput =
    customSelected ||
    Boolean(normalizedValue && normalizedValue !== ANY_TRACKED_COMPETITOR && !matchedOption);
  const selectValue = showCustomInput
    ? CUSTOM_COMPETITOR_OPTION
    : normalizedValue === ANY_TRACKED_COMPETITOR
      ? ANY_TRACKED_COMPETITOR
      : (matchedOption?.domain ?? "");

  return (
    <div className="grid gap-2">
      <input type="hidden" {...register} />
      <FormField htmlFor="alert-competitorDomain-picker" label={t("competitorDomain")}>
        <MenuSelect
          ariaLabel={t("competitorDomain")}
          id="alert-competitorDomain-picker"
          onChange={(next) => {
            if (next === CUSTOM_COMPETITOR_OPTION) {
              setCustomSelected(true);
              if (normalizedValue === ANY_TRACKED_COMPETITOR) onChange("");
              return;
            }
            setCustomSelected(false);
            onChange(next);
          }}
          options={[
            ...(selectValue === "" ? [{ label: t("chooseCompetitor"), value: "" }] : []),
            { label: t("anyTrackedCompetitor"), value: ANY_TRACKED_COMPETITOR },
            ...competitors.map((competitor) => ({
              label:
                competitor.label.toLowerCase() !== competitor.domain.toLowerCase()
                  ? `${competitor.label} (${competitor.domain})`
                  : competitor.domain,
              value: competitor.domain,
            })),
            { label: t("customCompetitorDomain"), value: CUSTOM_COMPETITOR_OPTION },
          ]}
          size="input"
          value={selectValue}
        />
        {error && !showCustomInput ? (
          <span className="text-ui-caption text-red-text">{error}</span>
        ) : null}
      </FormField>
      {showCustomInput ? (
        <FormField htmlFor={`alert-${register.name}`} label={t("customCompetitorLabel")}>
          <Input
            id={`alert-${register.name}`}
            onChange={(event) => onChange(event.target.value)}
            placeholder={t("customCompetitorPlaceholder")}
            value={normalizedValue}
          />
          {error ? <span className="text-ui-caption text-red-text">{error}</span> : null}
        </FormField>
      ) : null}
    </div>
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
