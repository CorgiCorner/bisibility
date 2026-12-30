"use client";

import { Disclosure } from "@/components/ui/Disclosure";
import { FieldLabel } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { monthDays, weekdays } from "@/lib/rank-check/schedule-calendar";
import { scheduleTimezoneOptions } from "@/lib/schedules/form-defaults";
import { scheduleNameAfterChange } from "@/lib/schedules/suggested-name";
import { cn } from "@/lib/ui/cn";
import { useLocale, useTranslations } from "next-intl";
import type { PathValue, UseFormReturn } from "react-hook-form";
import {
  ScheduleEditorErrorText,
  ScheduleEditorSelectField,
} from "./ScheduleEditorFieldPrimitives";
import {
  cronPreview,
  type ScheduleEditorProjectDefaults,
  type ScheduleEditorProvider,
  type ScheduleEditorValues,
} from "./ScheduleEditorModel";
import {
  cronPreviewDetail,
  cronPreviewRuns,
  depthSelectOptions,
  providerSelectOptions,
} from "./schedule-editor-field-options";
import { useScheduleNameLabels } from "./useScheduleNameLabels";

type ScheduleEditorFieldsProps = {
  prefilled?: boolean;
  connectedProviders: readonly ScheduleEditorProvider[];
  form: UseFormReturn<ScheduleEditorValues>;
  projectDefaults: ScheduleEditorProjectDefaults;
  projectTimezone: string;
  referenceIso?: string;
};

const labelClass = "text-[12px] font-semibold text-fg";
const fieldClass = "";
const triggerClass = "normal-case tracking-normal";

export function ScheduleEditorFields({
  prefilled = false,
  connectedProviders,
  form,
  projectDefaults,
  projectTimezone,
  referenceIso,
}: Readonly<ScheduleEditorFieldsProps>) {
  const locale = useLocale();
  const t = useTranslations("projectRuns.schedules");
  const monthDay = (day: number) => t("cadenceLabels.dayOfMonth", { day });
  const scheduleNames = useScheduleNameLabels(monthDay);
  const {
    formState: { errors },
    register,
    setValue,
    watch,
  } = form;
  const frequency = watch("frequency");
  const timezone = watch("timezone");
  const timeOfDay = watch("timeOfDay");
  const cronExpression = watch("cronExpression");
  function setCadenceValue<
    K extends "frequency" | "weekday" | "dayOfMonth" | "timeOfDay" | "cronExpression",
  >(field: K, value: ScheduleEditorValues[K]) {
    const before = form.getValues();
    setValue(
      "name",
      scheduleNameAfterChange(before.name, before, { ...before, [field]: value }, scheduleNames),
    );
    setValue(field, value as PathValue<ScheduleEditorValues, K>, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }
  const preview =
    frequency === "custom_cron"
      ? cronPreview(cronExpression, timezone || projectTimezone, referenceIso)
      : null;
  const timezoneOptions = scheduleTimezoneOptions(
    projectTimezone,
    timezone,
    projectTimezone
      ? t("useProjectTimeZoneNamed", { timezone: projectTimezone })
      : t("useProjectTimeZone"),
  );
  const previewDetail = cronPreviewDetail(preview, t);
  const previewRuns = cronPreviewRuns(preview, locale);
  const previewTimeZone = preview?.timeZone ?? projectTimezone;
  const overrideHelp = t("editor.overrideHelp");
  const providerOptions = providerSelectOptions(t, projectDefaults, connectedProviders);
  const depthOptions = depthSelectOptions(t, projectDefaults);
  const frequencies = [
    { label: t("frequencyDaily"), value: "daily" },
    { label: t("frequencyWeekly"), value: "weekly" },
    { label: t("frequencyMonthly"), value: "monthly" },
    { label: t("editor.customCron"), value: "custom_cron" },
  ] as const;
  const advancedSettings = (
    <div className="flex flex-wrap gap-3.5">
      <ScheduleEditorSelectField
        ariaLabel={t("editor.startWindow")}
        form={form}
        label={t("editor.startWindow")}
        labelClass={labelClass}
        name="jitterMinutes"
        options={[
          { label: t("editor.jitterFifteen"), value: "15" },
          { label: t("editor.jitterExact"), value: "0" },
          { label: t("editor.jitterSixty"), value: "60" },
        ]}
        triggerClassName={triggerClass}
        help={t("editor.startWindowHelp")}
      />
      <ScheduleEditorSelectField
        ariaLabel={t("editor.depth")}
        form={form}
        help={overrideHelp}
        label={t("editor.depth")}
        labelClass={labelClass}
        name="serpDepth"
        options={depthOptions}
        triggerClassName={triggerClass}
      />
      <ScheduleEditorSelectField
        ariaLabel={t("provider")}
        form={form}
        help={overrideHelp}
        label={t("provider")}
        labelClass={labelClass}
        name="providerPolicy"
        options={providerOptions}
        triggerClassName={triggerClass}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3.5 p-4">
      <div className="flex flex-col gap-1.5">
        <FieldLabel className={labelClass} htmlFor="schedule-name" label={t("name")} />
        <Input
          aria-describedby={prefilled ? undefined : "schedule-name-help"}
          className={fieldClass}
          id="schedule-name"
          {...register("name")}
        />
        {!prefilled ? (
          <span className="text-[11px] leading-5 text-fg-muted" id="schedule-name-help">
            {t("editor.nameHelp")}
          </span>
        ) : null}
        <ScheduleEditorErrorText text={errors.name?.message} />
      </div>

      <div className="flex flex-col gap-1.5">
        <FieldLabel className={labelClass} label={t("frequency")} />
        <input type="hidden" {...register("frequency")} />
        {prefilled ? (
          <MenuSelect
            ariaLabel={t("frequency")}
            matchTriggerWidth
            onChange={(value) =>
              setCadenceValue("frequency", value as ScheduleEditorValues["frequency"])
            }
            options={frequencies}
            size="input"
            triggerClassName={triggerClass}
            value={frequency}
          />
        ) : (
          <SegmentedControl
            ariaLabel={t("frequency")}
            fitContent
            onChange={(value) => setCadenceValue("frequency", value)}
            options={frequencies}
            size="field"
            value={frequency}
          />
        )}
      </div>

      <div data-testid="schedule-cadence-fields">
        {frequency === "custom_cron" ? (
          <div className="flex flex-col gap-1.5">
            <FieldLabel
              className={labelClass}
              htmlFor="schedule-cron"
              label={t("editor.cronExpression")}
            />
            <Input
              aria-label={t("editor.cronExpression")}
              className={cn(fieldClass, "font-mono")}
              id="schedule-cron"
              {...register("cronExpression")}
              onChange={(event) => setCadenceValue("cronExpression", event.currentTarget.value)}
            />
            {previewDetail ? (
              <span className="text-[11.5px] leading-5 text-fg-muted">{previewDetail}</span>
            ) : null}
            {previewRuns ? (
              <span className="text-[11.5px] leading-5 text-fg">
                {t("editor.nextThree", { runs: previewRuns.join(", "), timeZone: previewTimeZone })}
              </span>
            ) : null}
            <ScheduleEditorErrorText text={errors.cronExpression?.message} />
          </div>
        ) : null}

        <div className={cn("grid items-start gap-3.5", !prefilled && "grid-cols-2")}>
          {frequency === "weekly" && timeOfDay ? (
            <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1.5">
              <FieldLabel className={labelClass} label={t("weekday")} />
              <input type="hidden" {...register("weekday")} />
              <MenuSelect
                size="input"
                ariaLabel={t("weekday")}
                onChange={(value) =>
                  setCadenceValue("weekday", value as ScheduleEditorValues["weekday"])
                }
                options={weekdays.map((value) => ({ label: t(`weekdays.${value}`), value }))}
                triggerClassName={triggerClass}
                value={watch("weekday")}
              />
            </div>
          ) : null}
          {frequency === "monthly" && timeOfDay ? (
            <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1.5">
              <FieldLabel className={labelClass} label={t("dayOfMonth")} />
              <input type="hidden" {...register("dayOfMonth")} />
              <MenuSelect
                size="input"
                ariaLabel={t("dayOfMonth")}
                onChange={(value) =>
                  setCadenceValue("dayOfMonth", value as ScheduleEditorValues["dayOfMonth"])
                }
                options={monthDays.map((value, index) => ({ label: monthDay(index + 1), value }))}
                triggerClassName={triggerClass}
                value={watch("dayOfMonth")}
              />
            </div>
          ) : null}
          {frequency !== "custom_cron" ? (
            <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1.5">
              <FieldLabel className={labelClass} htmlFor="schedule-time" label={t("time")} />
              <Input
                aria-label={t("editor.time24")}
                aria-describedby="schedule-time-help"
                aria-invalid={Boolean(errors.timeOfDay)}
                aria-errormessage={errors.timeOfDay ? "schedule-time-error" : undefined}
                className={fieldClass}
                id="schedule-time"
                inputMode="numeric"
                placeholder={t("editor.noFixedTime")}
                {...register("timeOfDay")}
                onChange={(event) => setCadenceValue("timeOfDay", event.currentTarget.value)}
              />
              <span className="text-[11px] leading-5 text-fg-muted" id="schedule-time-help">
                {watch("timeOfDay")
                  ? t("editor.thirtyMinuteSteps")
                  : frequency === "daily"
                    ? t("editor.noFixedDaily")
                    : t("editor.noFixedInterval")}
              </span>
              <ScheduleEditorErrorText id="schedule-time-error" text={errors.timeOfDay?.message} />
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel className={labelClass} label={t("timeZone")} />
        <input type="hidden" {...register("timezone")} />
        <MenuSelect
          size="input"
          ariaLabel={t("timeZone")}
          onChange={(value) =>
            setValue("timezone", value, { shouldDirty: true, shouldValidate: true })
          }
          options={timezoneOptions}
          selectedContent={
            prefilled && !timezone && projectTimezone ? () => projectTimezone : undefined
          }
          searchable
          searchPlaceholder={t("timezoneSearch")}
          triggerClassName={triggerClass}
          value={timezone}
        />
      </div>

      {prefilled ? (
        <Disclosure
          title={t("editor.advancedSettings")}
          variant="inline"
          titleClassName="text-ui-body font-medium"
          summaryClassName="min-h-11 sm:min-h-10"
          contentClassName="pt-3"
        >
          {advancedSettings}
        </Disclosure>
      ) : (
        advancedSettings
      )}
    </div>
  );
}
