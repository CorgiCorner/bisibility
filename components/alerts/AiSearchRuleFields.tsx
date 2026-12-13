"use client";

import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import { MenuSelect } from "@/components/ui/MenuSelect";
import {
  AI_SEARCH_DIRECTIONS,
  AI_SEARCH_METRICS,
  AI_SEARCH_MIN_VOLUME_MAX,
  AI_SEARCH_RULE_DEFAULTS,
  AI_SEARCH_THRESHOLD_MAX,
  AI_SEARCH_WINDOW_DAYS,
  type AiSearchDirection,
  type AiSearchMetric,
  type AiSearchRuleParams,
  aiSearchVolumeMetric,
} from "@/lib/alerts/ai-search-rule-params";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { useTranslations } from "next-intl";
import type { FieldError, UseFormReturn } from "react-hook-form";

function fieldValidation(
  error: FieldError | undefined,
  id: string,
  text: string,
  captionId?: string,
) {
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [captionId, errorId].filter(Boolean).join(" ") || undefined;
  return {
    input: { "aria-describedby": describedBy, "aria-invalid": Boolean(error) },
    menu: { ariaDescribedBy: describedBy, ariaInvalid: Boolean(error) },
    message: error ? (
      <span className="text-ui-caption text-red-text" id={errorId}>
        {text}
      </span>
    ) : null,
  };
}

export function AiSearchRuleFields({
  properties,
  form,
  onChoiceChange,
}: Readonly<{
  properties: readonly string[];
  form: UseFormReturn<NewRuleForm>;
  onChoiceChange: (metric: AiSearchMetric, direction: AiSearchDirection) => void;
}>) {
  const t = useTranslations("projectAlerts.drawer.aiSearch");
  const {
    formState: { errors },
    register,
    setValue,
    watch,
  } = form;
  const targetKey = watch("targetKey");
  const metric = watch("metric") ?? AI_SEARCH_RULE_DEFAULTS.metric;
  const direction = watch("direction") ?? AI_SEARCH_RULE_DEFAULTS.direction;
  const windowDays = watch("windowDays") ?? AI_SEARCH_RULE_DEFAULTS.windowDays;
  const unavailable = Boolean(targetKey && !properties.includes(targetKey));
  const options = [
    { label: t("chooseProperty"), value: "" },
    ...properties.map((key) => ({ label: key, value: key })),
  ];
  if (targetKey && unavailable) options.unshift({ label: targetKey, value: targetKey });
  const validate = { shouldDirty: true, shouldValidate: true };
  const minimumLabel = t(`minimum.${aiSearchVolumeMetric(metric)}`);
  const propertyHelp = !errors.targetKey && (unavailable || !properties.length);
  const property = fieldValidation(
    errors.targetKey,
    "alert-property",
    t("activePropertyRequired"),
    propertyHelp ? "alert-property-help" : undefined,
  );
  const metricField = fieldValidation(errors.metric, "alert-ai-metric", t("errors.metric"));
  const directionField = fieldValidation(
    errors.direction,
    "alert-ai-direction",
    t("errors.direction"),
  );
  const threshold = fieldValidation(
    errors.changePct,
    "alert-ai-threshold",
    t("errors.threshold", { max: AI_SEARCH_THRESHOLD_MAX[direction] }),
  );
  const window = fieldValidation(errors.windowDays, "alert-ai-window", t("errors.window"));
  const minimum = fieldValidation(
    errors.minVolume,
    "alert-ai-min-volume",
    t("errors.minimum", { max: AI_SEARCH_MIN_VOLUME_MAX }),
    "alert-ai-help",
  );
  return (
    <div className="grid min-w-0 gap-4">
      <FormField
        htmlFor="alert-property"
        label={t("property")}
        caption={propertyHelp ? t("activePropertyRequired") : undefined}
        captionId="alert-property-help"
      >
        <MenuSelect
          id="alert-property"
          size="input"
          ariaLabel={t("property")}
          disabled={!properties.length}
          onChange={(value) => setValue("targetKey", value || undefined, validate)}
          options={options}
          value={targetKey ?? ""}
          {...property.menu}
        />
        {property.message}
      </FormField>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
        <FormField htmlFor="alert-ai-metric" label={t("metricLabel")}>
          <MenuSelect
            id="alert-ai-metric"
            size="input"
            ariaLabel={t("metricLabel")}
            onChange={(value) => onChoiceChange(value as AiSearchMetric, direction)}
            options={AI_SEARCH_METRICS.map((value) => ({ label: t(`metric.${value}`), value }))}
            value={metric}
            {...metricField.menu}
          />
          {metricField.message}
        </FormField>
        <FormField htmlFor="alert-ai-direction" label={t("directionLabel")}>
          <MenuSelect
            id="alert-ai-direction"
            size="input"
            ariaLabel={t("directionLabel")}
            onChange={(value) => onChoiceChange(metric, value as AiSearchDirection)}
            options={AI_SEARCH_DIRECTIONS.map((value) => ({
              label: t(`direction.${value}`),
              value,
            }))}
            value={direction}
            {...directionField.menu}
          />
          {directionField.message}
        </FormField>
        <FormField htmlFor="alert-ai-threshold" label={t("threshold")}>
          <Input
            id="alert-ai-threshold"
            max={AI_SEARCH_THRESHOLD_MAX[direction]}
            min={1}
            step={1}
            required
            type="number"
            {...register("changePct", { onBlur: () => void form.trigger("changePct") })}
            {...threshold.input}
          />
          {threshold.message}
        </FormField>
        <FormField htmlFor="alert-ai-window" label={t("windowLabel")}>
          <MenuSelect
            id="alert-ai-window"
            size="input"
            ariaLabel={t("windowLabel")}
            onChange={(value) =>
              setValue("windowDays", Number(value) as AiSearchRuleParams["windowDays"], validate)
            }
            options={AI_SEARCH_WINDOW_DAYS.map((days) => ({
              label: t("days", { days }),
              value: String(days),
            }))}
            value={String(windowDays)}
            {...window.menu}
          />
          {window.message}
        </FormField>
      </div>
      <FormField
        htmlFor="alert-ai-min-volume"
        label={minimumLabel}
        caption={t("help")}
        captionId="alert-ai-help"
      >
        <Input
          id="alert-ai-min-volume"
          max={AI_SEARCH_MIN_VOLUME_MAX}
          min={0}
          step={1}
          required
          type="number"
          {...register("minVolume", { onBlur: () => void form.trigger("minVolume") })}
          {...minimum.input}
        />
        {minimum.message}
      </FormField>
    </div>
  );
}
