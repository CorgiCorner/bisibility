"use client";
import { capacityActionClient } from "@/lib/capacity/action";

const addManagedCompetitor = capacityActionClient(addManagedCompetitorCapacityAction);

import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { presentSafeActionError } from "@/components/keywords/safe-action-error";
import { Button } from "@/components/ui/Button";
import { inputClassName } from "@/components/ui/input-styles";
import { Sheet } from "@/components/ui/Sheet";
import { addManagedCompetitor as addManagedCompetitorCapacityAction } from "@/lib/actions/competitors";
import {
  type AddManagedCompetitorInput,
  addManagedCompetitorSchema,
  type SuggestedCompetitor,
} from "@/lib/competitors/types";
import { useZodForm } from "@/lib/forms/use-zod-form";
import { InfoIcon as Info } from "@phosphor-icons/react/dist/csr/Info";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { presentCompetitorValidationMessage } from "./competitor-validation-presentation";

type AddCompetitorDrawerProps = {
  canCreate: boolean;
  onClose: () => void;
  open: boolean;
  projectId: string;
  suggestions: SuggestedCompetitor[];
};

const labelClass =
  "flex flex-col gap-[7px] font-sans tabular-nums text-[10px] uppercase tracking-[0.5px] text-fg-muted";
const fieldClass = `${inputClassName} rounded-control px-[13px] py-[11px] text-[14px] font-medium`;

function labelFromDomain(domain: string) {
  return domain.split(".")[0] ?? domain;
}

export function AddCompetitorDrawer({
  canCreate,
  onClose,
  open,
  projectId,
  suggestions,
}: Readonly<AddCompetitorDrawerProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const sharedErrors = useSharedErrorMessages();
  const router = useRouter();
  const [actionError, setActionError] = useState<string | null>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    reset,
    setValue,
  } = useZodForm<AddManagedCompetitorInput>(addManagedCompetitorSchema, {
    defaultValues: {
      domain: "",
      label: "",
      projectId,
    },
  });

  if (!canCreate) return null;

  function closeDrawer() {
    setActionError(null);
    reset({ domain: "", label: "", projectId });
    onClose();
  }

  function handleClose() {
    if (isSubmitting) return;
    closeDrawer();
  }

  function pickSuggestion(domain: string) {
    setValue("domain", domain, { shouldDirty: true, shouldValidate: true });
    setValue("label", labelFromDomain(domain), {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  async function save(values: AddManagedCompetitorInput) {
    setActionError(null);
    try {
      await addManagedCompetitor(values);
      closeDrawer();
      router.refresh();
    } catch (error) {
      setActionError(presentSafeActionError(error, sharedErrors, t("addError")));
    }
  }

  return (
    <Sheet
      footer={
        <div className="flex items-center gap-2.5">
          <Button disabled={isSubmitting} onClick={handleClose} type="button" variant="secondary">
            {t("cancel")}
          </Button>
          <Button
            className="flex-1"
            form="add-competitor-form"
            loading={isSubmitting}
            loadingLabel={t("adding")}
            startIcon={<Plus aria-hidden size={14} weight="regular" />}
            type="submit"
          >
            {t("addCompetitor")}
          </Button>
        </div>
      }
      onClose={handleClose}
      open={open}
      title={
        <span className="block">
          {t("addCompetitor")}
          <span className="mt-[3px] block text-[13px] font-normal tracking-normal text-fg-muted">
            {t("addCompetitorDescription")}
          </span>
        </span>
      }
    >
      <form
        aria-busy={isSubmitting}
        className="flex flex-col gap-5"
        id="add-competitor-form"
        onSubmit={handleSubmit(save)}
      >
        <input type="hidden" {...register("projectId")} />
        <label className={labelClass}>
          {t("domain")}
          <input
            className={`${fieldClass} font-sans tabular-nums`}
            disabled={isSubmitting}
            placeholder={t("domainPlaceholder")}
            {...register("domain")}
          />
          <span className="font-sans tabular-nums text-[10px] normal-case tracking-normal text-fg-muted">
            {errors.domain?.message
              ? presentCompetitorValidationMessage(errors.domain.message, t)
              : t("bareDomainHint")}
          </span>
        </label>

        <label className={labelClass}>
          {t("label")}
          <input
            className={fieldClass}
            disabled={isSubmitting}
            placeholder={t("competitorLabelPlaceholder")}
            {...register("label")}
          />
          <span className="font-sans tabular-nums text-[10px] normal-case tracking-normal text-fg-muted">
            {errors.label?.message
              ? presentCompetitorValidationMessage(errors.label.message, t)
              : t("labelHint")}
          </span>
        </label>

        <section className="overflow-hidden rounded-card border border-border">
          <div className="bg-bg-sunken px-[15px] py-3 font-sans tabular-nums text-[10px] uppercase tracking-[0.5px] text-fg-muted">
            {t("observedInSerps")}
          </div>
          {suggestions.length > 0 ? (
            suggestions.map((suggestion) => (
              <div
                className="flex items-center gap-3 border-border border-t px-[15px] py-3"
                key={suggestion.domain}
              >
                <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-control bg-bg-sunken font-sans tabular-nums text-[11px] font-semibold text-fg-muted">
                  {suggestion.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{suggestion.domain}</span>
                  <span className="block font-sans tabular-nums text-[10.5px] text-fg-muted">
                    {t("observedKeywords", { count: suggestion.overlap })}
                  </span>
                </span>
                <button
                  className="inline-flex shrink-0 items-center gap-1 rounded-control border border-border-control bg-bg-elev px-3 py-1.5 text-xs font-semibold text-fg outline-none transition-colors hover:border-border-control-hover hover:text-accent-text focus-visible:border-accent focus-visible:text-accent-text"
                  disabled={isSubmitting}
                  onClick={() => pickSuggestion(suggestion.domain)}
                  type="button"
                >
                  <Plus aria-hidden size={12} weight="regular" />
                  {t("use")}
                </button>
              </div>
            ))
          ) : (
            <div className="border-border border-t px-[15px] py-3 text-[12.5px] leading-5 text-fg-muted">
              {t("noObservedCompetitors")}
            </div>
          )}
        </section>

        <div className="flex items-start gap-[9px] rounded-control border border-dashed border-border bg-transparent px-3.5 py-3 text-xs leading-5 text-fg-muted">
          <span className="flex h-5 shrink-0 items-center">
            <Info weight="regular" aria-hidden className="text-accent-text" size={15} />
          </span>
          <span>{t("competitorUpdateHint")}</span>
        </div>
        {actionError ? (
          <span className="font-sans tabular-nums text-[11px] text-red-text">{actionError}</span>
        ) : null}
      </form>
    </Sheet>
  );
}
