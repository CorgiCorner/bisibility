"use client";
import { FieldLabel } from "@/components/ui/FieldLabel";
import { Input } from "@/components/ui/Input";
import {
  centsToCreditMillis,
  creditMillisToCents,
  formatCreditPrice,
  formatExactCredits,
  parseCreditCount,
} from "@/lib/format/credit-count";
import { cn } from "@/lib/ui/cn";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller } from "react-hook-form";
import type { AiResearchForm } from "./AiVisibilityFields";

export function AiResearchCostCap({
  form,
  disabled = false,
  advisory = false,
  credits = false,
  className,
}: Readonly<{
  form: AiResearchForm;
  disabled?: boolean;
  advisory?: boolean;
  credits?: boolean;
  className?: string;
}>) {
  const t = useTranslations("projectAiResearch");
  const locale = useLocale();
  const id = useId();
  const hint = useId();
  const [invalidDraft, setInvalidDraft] = useState("");
  const creditCents = (value: string) => {
    try {
      const cents = Number(creditMillisToCents(parseCreditCount(value, locale)));
      return Number.isInteger(cents) && cents <= 1000 ? cents : Number.NaN;
    } catch {
      return Number.NaN;
    }
  };
  const label = t(credits ? "creditCostCap" : advisory ? "estimatedCostLimit" : "costCap");
  return (
    <div className={cn("grid w-full gap-2 text-ui-body", className)}>
      <Controller
        name={advisory ? "estimated_cost_limit_cents" : "max_cost_cents"}
        control={form.control}
        render={({ field }) => (
          <div className="grid gap-2">
            <FieldLabel htmlFor={id} label={label} />
            <Input
              className="max-w-40"
              id={id}
              aria-describedby={hint}
              aria-invalid={
                field.value !== undefined && !Number.isFinite(field.value) ? true : undefined
              }
              type={credits ? "text" : "number"}
              inputMode="decimal"
              min={credits ? undefined : 0}
              max={credits ? undefined : 10}
              step={credits ? undefined : 0.01}
              disabled={disabled}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={
                Number.isFinite(field.value)
                  ? credits
                    ? formatExactCredits(centsToCreditMillis(String(field.value)), locale, false)
                    : (field.value as number) / 100
                  : credits
                    ? invalidDraft
                    : ""
              }
              onChange={(event) => {
                const value = event.target.value;
                if (credits) {
                  setInvalidDraft(value);
                  field.onChange(creditCents(value));
                } else {
                  field.onChange(value === "" ? Number.NaN : Math.round(Number(value) * 100));
                }
              }}
            />
            <span id={hint} className="text-ui-caption text-fg-muted">
              {credits && !Number.isFinite(field.value)
                ? t("creditCostCapInvalid")
                : t(advisory ? "advisoryAmountHint" : "maximumAmountHint", {
                    amount: credits
                      ? formatCreditPrice(centsToCreditMillis(String(field.value)), locale)
                      : new Intl.NumberFormat(locale, {
                          style: "currency",
                          currency: "USD",
                        }).format(
                          (Number.isFinite(field.value) ? (field.value as number) : 0) / 100,
                        ),
                  })}
            </span>
          </div>
        )}
      />
    </div>
  );
}
