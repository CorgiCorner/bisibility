"use client";
import { capacityActionClient } from "@/lib/capacity/action";

const addManagedCompetitor = capacityActionClient(addManagedCompetitorCapacityAction);

import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { presentSafeActionError } from "@/components/keywords/safe-action-error";
import { Button } from "@/components/ui/Button";
import { inputClassName } from "@/components/ui/input-styles";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Sheet } from "@/components/ui/Sheet";
import { addManagedCompetitor as addManagedCompetitorCapacityAction } from "@/lib/actions/competitors";
import {
  type AddManagedCompetitorInput,
  addManagedCompetitorSchema,
  type SuggestedCompetitor,
} from "@/lib/competitors/types";
import { competitorWorkspaceHref } from "@/lib/competitors/workspace-navigation";
import { useZodForm } from "@/lib/forms/use-zod-form";
import { InfoIcon as Info } from "@phosphor-icons/react/dist/csr/Info";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { AddCompetitorBulkForm, parseBulkCompetitorDomains } from "./AddCompetitorBulkForm";
import { presentCompetitorValidationMessage } from "./competitor-validation-presentation";

type AddCompetitorDrawerProps = {
  canCreate: boolean;
  onClose: () => void;
  open: boolean;
  projectDomain?: string;
  projectId: string;
  projectRef?: string;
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
  projectDomain,
  projectId,
  projectRef,
  suggestions,
}: Readonly<AddCompetitorDrawerProps>) {
  const t = useTranslations("projectCompetitors.ui");
  const drawerT = useTranslations("projectCompetitors.ui.addDrawer");
  const sharedErrors = useSharedErrorMessages();
  const router = useRouter();
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [bulkText, setBulkText] = useState("");
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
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

  const bulkParsed = useMemo(
    () => parseBulkCompetitorDomains(bulkText, projectDomain),
    [bulkText, projectDomain],
  );

  if (!canCreate) return null;

  const busy = isSubmitting || bulkSubmitting;

  function closeDrawer() {
    setActionError(null);
    setBulkText("");
    reset({ domain: "", label: "", projectId });
    onClose();
  }

  function handleClose() {
    if (busy) return;
    closeDrawer();
  }

  function pickSuggestion(domain: string) {
    setMode("single");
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

  async function saveBulk() {
    if (bulkParsed.valid.length === 0 || bulkSubmitting) return;
    setBulkSubmitting(true);
    setActionError(null);
    let addedAny = false;
    const candidates = bulkParsed.valid;
    for (let index = 0; index < candidates.length; index += 1) {
      const domain = candidates[index];
      try {
        await addManagedCompetitor({ domain, projectId });
        addedAny = true;
      } catch (error) {
        setBulkText(candidates.slice(index).join("\n"));
        setActionError(presentSafeActionError(error, sharedErrors, t("addError")));
        if (addedAny) router.refresh();
        setBulkSubmitting(false);
        return;
      }
    }
    closeDrawer();
    router.refresh();
    setBulkSubmitting(false);
  }

  return (
    <Sheet
      footer={
        <div className="flex items-center gap-2.5">
          <Button disabled={busy} onClick={handleClose} type="button" variant="secondary">
            {t("cancel")}
          </Button>
          {mode === "single" ? (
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
          ) : (
            <Button
              className="flex-1"
              disabled={bulkParsed.valid.length === 0}
              loading={bulkSubmitting}
              loadingLabel={t("adding")}
              onClick={() => void saveBulk()}
              startIcon={<Plus aria-hidden size={14} weight="regular" />}
              type="button"
            >
              {drawerT("addMultiple", { count: bulkParsed.valid.length })}
            </Button>
          )}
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
      <div className="flex flex-col gap-4">
        <SegmentedControl
          ariaLabel={t("addCompetitor")}
          fitContent
          onChange={setMode}
          options={[
            { label: drawerT("singleMode"), value: "single" as const },
            { label: drawerT("bulkMode"), value: "bulk" as const },
          ]}
          size="toolbar"
          value={mode}
        />

        {mode === "single" ? (
          <form
            aria-busy={isSubmitting}
            className="flex flex-col gap-4"
            id="add-competitor-form"
            onSubmit={handleSubmit(save)}
          >
            <input type="hidden" {...register("projectId")} />
            <label className={labelClass}>
              {t("domain")}
              <input
                className={`${fieldClass} font-sans tabular-nums`}
                disabled={busy}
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
                disabled={busy}
                placeholder={t("competitorLabelPlaceholder")}
                {...register("label")}
              />
              <span className="font-sans tabular-nums text-[10px] normal-case tracking-normal text-fg-muted">
                {errors.label?.message
                  ? presentCompetitorValidationMessage(errors.label.message, t)
                  : t("labelHint")}
              </span>
            </label>
          </form>
        ) : (
          <AddCompetitorBulkForm
            bulkText={bulkText}
            busy={busy}
            fieldClass={fieldClass}
            invalidOrDupCount={bulkParsed.invalidOrDup}
            labelClass={labelClass}
            onChange={setBulkText}
            validCount={bulkParsed.valid.length}
          />
        )}

        <section className="overflow-hidden rounded-card border border-border">
          <div className="flex items-center justify-between gap-2 bg-bg-sunken px-[15px] py-2.5 font-sans tabular-nums text-[10px] uppercase tracking-[0.5px] text-fg-muted">
            <span>{t("observedInSerps")}</span>
            {projectRef ? (
              <Link
                className="text-[11px] font-semibold normal-case tracking-normal text-accent-text hover:underline"
                href={competitorWorkspaceHref(projectRef, { tab: "discover" })}
                onClick={handleClose}
              >
                {drawerT("openDiscoverLink")}
              </Link>
            ) : null}
          </div>
          {suggestions.length > 0 ? (
            suggestions.map((suggestion) => (
              <div
                className="flex items-center gap-3 border-border border-t px-[15px] py-2.5"
                key={suggestion.domain}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-bg-sunken font-sans tabular-nums text-[11px] font-semibold text-fg-muted">
                  {suggestion.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{suggestion.domain}</span>
                  <span className="block font-sans tabular-nums text-[10.5px] text-fg-muted">
                    {t("observedKeywords", { count: suggestion.overlap })}
                  </span>
                </span>
                <button
                  className="inline-flex shrink-0 items-center gap-1 rounded-control border border-border-control bg-bg-elev px-2.5 py-1 text-xs font-semibold text-fg outline-none transition-colors hover:border-border-control-hover hover:text-accent-text"
                  disabled={busy}
                  onClick={() => pickSuggestion(suggestion.domain)}
                  type="button"
                >
                  <Plus aria-hidden size={12} weight="regular" />
                  {t("use")}
                </button>
              </div>
            ))
          ) : (
            <div className="border-border border-t px-[15px] py-2.5 text-[12.5px] leading-5 text-fg-muted">
              {t("noObservedCompetitors")}
            </div>
          )}
        </section>

        <div className="flex items-start gap-[9px] rounded-control border border-dashed border-border bg-transparent px-3.5 py-2.5 text-xs leading-5 text-fg-muted">
          <Info
            weight="regular"
            aria-hidden
            className="mt-0.5 shrink-0 text-accent-text"
            size={15}
          />
          <span>{t("competitorUpdateHint")}</span>
        </div>
        {actionError ? (
          <span className="font-sans tabular-nums text-[11px] text-red-text">{actionError}</span>
        ) : null}
      </div>
    </Sheet>
  );
}
