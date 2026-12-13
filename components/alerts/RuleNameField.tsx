import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { useTranslations } from "next-intl";
import type { FieldError, UseFormRegister } from "react-hook-form";
import { localizedRuleFieldError } from "./new-rule-condition-fields";

export function RuleNameField({
  error,
  onEdit,
  register,
}: Readonly<{
  error?: FieldError;
  onEdit?: () => void;
  register: UseFormRegister<NewRuleForm>;
}>) {
  const t = useTranslations("projectAlerts.drawer");
  const errorMessage = localizedRuleFieldError("name", error, {}, t);
  return (
    <FormField htmlFor="alert-rule-name" label={t("ruleName")}>
      <Input
        aria-label={t("ruleName")}
        aria-describedby={errorMessage ? "alert-rule-name-error" : undefined}
        aria-invalid={Boolean(errorMessage)}
        id="alert-rule-name"
        {...register("name", { onChange: onEdit })}
      />
      {errorMessage ? (
        <span className="text-ui-caption text-red-text" id="alert-rule-name-error">
          {errorMessage}
        </span>
      ) : null}
    </FormField>
  );
}
