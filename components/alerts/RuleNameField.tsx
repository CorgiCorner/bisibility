import { FormField } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import type { NewRuleForm } from "@/lib/alerts/new-rule-data";
import { useTranslations } from "next-intl";
import type { FieldError, UseFormRegister } from "react-hook-form";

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
  return (
    <FormField htmlFor="alert-rule-name" label={t("ruleName")}>
      <Input
        aria-label={t("ruleName")}
        aria-describedby={error ? "alert-rule-name-error" : undefined}
        aria-invalid={Boolean(error)}
        id="alert-rule-name"
        {...register("name", { onChange: onEdit })}
      />
      {error ? (
        <span className="text-ui-caption text-red-text" id="alert-rule-name-error">
          {error.message}
        </span>
      ) : null}
    </FormField>
  );
}
