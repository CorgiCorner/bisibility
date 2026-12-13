"use client";

import { FormField } from "@/components/ui/FieldLabel";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { ruleSeverityMeta } from "@/lib/alerts/new-rule-data";
import { type AlertSeverity, alertSeverities } from "@/lib/alerts/severity";
import { useTranslations } from "next-intl";

function severityLabel(
  value: AlertSeverity,
  t: ReturnType<typeof useTranslations<"projectAlerts.feed">>,
) {
  if (value === "urgent") return t("severityUrgent");
  if (value === "warning") return t("severityWarning");
  return t("severityInfo");
}

export function AlertSeveritySelect({
  onChange,
  value,
}: Readonly<{ onChange: (value: AlertSeverity) => void; value: AlertSeverity }>) {
  const t = useTranslations("projectAlerts.drawer");
  const feedT = useTranslations("projectAlerts.feed");
  const options = alertSeverities.map((optionValue) => ({
    icon: (
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: ruleSeverityMeta[optionValue].color }}
      />
    ),
    label: severityLabel(optionValue, feedT),
    value: optionValue,
  }));

  return (
    <FormField htmlFor="alert-rule-severity" label={t("severity")}>
      <MenuSelect
        id="alert-rule-severity"
        size="input"
        ariaLabel={t("severity")}
        leadingIcon={
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: ruleSeverityMeta[value].color }}
          />
        }
        onChange={(next) => onChange(next as AlertSeverity)}
        options={options}
        triggerClassName="[&>span:nth-of-type(2)]:flex-1 [&>span:nth-of-type(2)]:text-left"
        value={value}
      />
    </FormField>
  );
}
