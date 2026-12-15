"use client";

import { ActionPaymentOptionPicker } from "@/components/action-payment/ActionPaymentOptionPicker";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { inputCompoundControlSizeClassName } from "@/components/ui/input-styles";
import { MenuSelect } from "@/components/ui/MenuSelect";
import { quietChipVariants } from "@/components/ui/quiet-chip-styles";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import type { ActionPaymentOption } from "@/lib/action-payment/contract";
import { formatPaymentAmount } from "@/lib/action-payment/format";
import { useZodForm } from "@/lib/forms/use-zod-form";
import type { BacklinkTargetScope } from "@/lib/providers/types";
import { cn } from "@/lib/ui/cn";
import { GlobeSimpleIcon as GlobeSimple } from "@phosphor-icons/react/dist/csr/GlobeSimple";
import { LinkIcon as Link } from "@phosphor-icons/react/dist/csr/Link";
import { XIcon as X } from "@phosphor-icons/react/dist/csr/X";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";
import type { BacklinksEstimateView, BacklinksLimit } from "./backlinks-workspace-model";

const formSchema = z.object({ target: z.string().trim().min(1).max(2048) });
type FormValues = z.infer<typeof formSchema>;

type AnalyzeCardProps = {
  compact?: boolean;
  disabled?: boolean;
  estimate: BacklinksEstimateView;
  includeSubdomains: boolean;
  loadedScope?: BacklinkTargetScope;
  loadedTarget?: string;
  onIncludeSubdomainsChange: (value: boolean) => void;
  onLimitChange: (value: BacklinksLimit) => void;
  onPaymentOptionChange?: (option: ActionPaymentOption) => void;
  onProviderChange?: (provider: string) => void;
  onScopeChange: (value: BacklinkTargetScope) => void;
  onSubmit: () => void;
  onTargetChange: (value: string) => void;
  resultLimit: BacklinksLimit;
  provider?: string;
  providers?: { label: string; value: string }[];
  scope: BacklinkTargetScope;
  submitting?: boolean;
  target: string;
};

export function AnalyzeCard({
  compact = false,
  disabled = false,
  estimate,
  includeSubdomains,
  loadedScope,
  loadedTarget,
  onIncludeSubdomainsChange,
  onLimitChange,
  onProviderChange,
  onPaymentOptionChange,
  onScopeChange,
  onSubmit,
  onTargetChange,
  resultLimit,
  provider,
  providers = [],
  scope,
  submitting = false,
  target,
}: Readonly<AnalyzeCardProps>) {
  const locale = useLocale();
  const t = useTranslations("projectBacklinks.workspace.analyze");
  const scopeOptions = [
    { label: t("wholeSite"), value: "site" },
    { label: t("exactPage"), value: "page" },
  ] as const;
  const limitOptions = [100, 300, 500, 1000].map((value) => ({
    label: t("topLinks", { count: value }),
    value: String(value),
  }));
  function analyzeLabel(submittingLabel: boolean) {
    const action = submittingLabel ? t("analyzing") : t("analyze");
    const quote = estimate.loading ? undefined : estimate.payment;
    if (quote?.cache.state === "hit") return t("cached", { action });
    return quote
      ? t("priced", { action, cost: formatPaymentAmount(quote.charge, locale) })
      : action;
  }
  const { handleSubmit, register, reset } = useZodForm<FormValues>(formSchema, {
    values: { target },
  });
  const [expanded, setExpanded] = useState(false);
  const [prevCompact, setPrevCompact] = useState(compact);
  if (compact !== prevCompact) {
    setPrevCompact(compact);
    if (compact) setExpanded(false);
  }
  const targetField = register("target");
  const targetIsSet = Boolean(target.trim() && estimate.valid);
  const analyzeDisabled = disabled || submitting || !targetIsSet;

  function clearTarget() {
    reset({ target: "" });
    onTargetChange("");
  }

  const compactTarget = loadedTarget || target;
  const compactScope = loadedScope ?? scope;

  if (compact && !expanded) {
    return (
      <Card className="min-w-0 px-4 py-2.5" size="md">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
            <GlobeSimple
              weight="regular"
              aria-hidden
              className="shrink-0 text-fg-muted"
              size={14}
            />
            <span className="truncate font-semibold text-fg">
              {compactTarget || t("targetPlaceholder")}
            </span>
            <span className="inline-flex items-center rounded-full border border-border bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-fg-muted">
              {compactScope === "page" ? t("exactPage") : t("wholeSite")} ·{" "}
              {t("topLinks", { count: resultLimit })}
            </span>
          </div>
          <Button onClick={() => setExpanded(true)} size="xs" type="button" variant="secondary">
            {t("changeTarget")}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className={cn("min-w-0", compact ? "p-3 sm:px-4 sm:py-2.5" : "p-4 sm:p-5")} size="md">
      <form
        className={cn("grid", compact ? "gap-2" : "gap-3")}
        onSubmit={handleSubmit(() => {
          if (analyzeDisabled) return;
          setExpanded(false);
          onSubmit();
        })}
      >
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:flex-wrap sm:items-start",
            compact ? "gap-2" : "gap-3",
          )}
        >
          <div
            data-input-shell
            className={`flex ${inputCompoundControlSizeClassName} min-w-0 flex-1 items-center gap-2 rounded-control border border-border-control bg-transparent focus-within:border-accent sm:min-w-[220px]`}
          >
            <GlobeSimple
              weight="regular"
              aria-hidden
              className="shrink-0 text-fg-muted"
              size={15}
            />
            {targetIsSet ? (
              <span className={cn(quietChipVariants({ size: "sm" }), "min-w-0 font-medium")}>
                <span className="truncate">{target}</span>
                <button
                  aria-label={t("removeTarget", { target })}
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full p-0 leading-none text-fg-muted outline-none transition-colors hover:bg-bg-elev hover:text-fg focus-visible:bg-bg-elev focus-visible:text-fg"
                  onClick={clearTarget}
                  type="button"
                >
                  <X aria-hidden className="block shrink-0" size={10} weight="regular" />
                </button>
              </span>
            ) : (
              <>
                <label className="sr-only" htmlFor="backlinks-target">
                  {t("targetLabel")}
                </label>
                <input
                  data-input-inner
                  {...targetField}
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="min-w-0 flex-1 bg-transparent p-0 text-ui-body leading-5 text-fg outline-none"
                  id="backlinks-target"
                  onChange={(event) => {
                    targetField.onChange(event);
                    onTargetChange(event.currentTarget.value);
                  }}
                  placeholder={t("targetPlaceholder")}
                  spellCheck={false}
                />
              </>
            )}
          </div>
          <SegmentedControl
            ariaLabel={t("scopeAria")}
            className="shrink-0"
            fitContent
            onChange={onScopeChange}
            optionClassName="min-w-[92px]"
            options={scopeOptions}
            size="field"
            value={scope}
          />
          <MenuSelect
            size="input"
            ariaLabel={t("limitAria")}
            onChange={(value) => onLimitChange(Number(value) as BacklinksLimit)}
            options={limitOptions}
            triggerClassName="w-auto justify-between lg:min-w-36"
            value={String(resultLimit)}
          />
          {providers.length > 1 && onProviderChange ? (
            <MenuSelect
              size="input"
              ariaLabel={t("provider")}
              disabled={submitting}
              onChange={onProviderChange}
              options={providers}
              triggerClassName="w-auto justify-between"
              value={provider ?? providers[0].value}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2.5">
            <Switch
              checked={includeSubdomains}
              className="border-0 bg-transparent px-0 py-0"
              disabled={scope === "page"}
              label={t("includeSubdomains")}
              labelClassName="font-normal"
              onChange={(event) => onIncludeSubdomainsChange(event.currentTarget.checked)}
            />
            <InfoTooltip text={t("subdomainsHelp")} />
          </span>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-4">
            {onPaymentOptionChange ? (
              <ActionPaymentOptionPicker
                size="input"
                options={estimate.paymentOptions ?? []}
                value={estimate.payment?.option.id ?? ""}
                disabled={estimate.loading || submitting}
                onChange={(id) => {
                  const option = estimate.paymentOptions?.find((item) => item.id === id);
                  if (option) onPaymentOptionChange(option);
                }}
              />
            ) : null}
            <Button
              size="input"
              disabled={analyzeDisabled}
              loading={submitting}
              loadingLabel={analyzeLabel(true)}
              startIcon={<Link aria-hidden size={14} weight="regular" />}
              style={{ minWidth: 216 }}
              title={!targetIsSet ? t("needTarget") : undefined}
              type="submit"
            >
              {analyzeLabel(false)}
            </Button>
            {compact ? (
              <Button onClick={() => setExpanded(false)} size="input" type="button" variant="ghost">
                {t("collapseForm")}
              </Button>
            ) : null}
          </div>
        </div>
      </form>
    </Card>
  );
}
