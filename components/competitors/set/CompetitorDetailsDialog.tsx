"use client";

import { presentCompetitorValidationMessage } from "@/components/competitors/competitor-validation-presentation";
import { useSharedErrorMessages } from "@/components/i18n/useSharedErrorMessages";
import { presentSafeActionError } from "@/components/keywords/safe-action-error";
import { Button } from "@/components/ui/Button";
import { FieldLabel } from "@/components/ui/FieldLabel";
import { InlineToken } from "@/components/ui/InlineToken";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  aliasesSchema,
  type CompetitorDetails,
  competitorDetailsFormSchema,
  excludedNamesSchema,
} from "@/lib/actions/competitor-set-input";
import {
  BRAND_NAME_IDENTITY_MESSAGE,
  BRAND_NAME_OVERLAP_MESSAGE,
  brandNameIdentityConflict,
} from "@/lib/ai-tracking/brand-name-schema";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useRef, useState } from "react";

type FieldErrors = Partial<Record<"aliases" | "domain" | "excludedNames", string>>;

export function CompetitorDetailsDialog({
  competitor,
  onClose,
  onSave,
}: Readonly<{
  competitor?: CompetitorDetails & { label?: string | null };
  onClose: () => void;
  onSave: (input: CompetitorDetails) => Promise<unknown>;
}>) {
  const t = useTranslations("projectCompetitors.ui");
  const tDiscovery = useTranslations("projectCompetitors.discovery");
  const sharedErrors = useSharedErrorMessages();
  const router = useRouter();
  const formId = useId();
  const pending = useRef(false);
  const [domain, setDomain] = useState(competitor?.domain ?? "");
  const [aliases, setAliases] = useState<string[]>(() => [...(competitor?.aliases ?? [])]);
  const [excludedNames, setExcludedNames] = useState<string[]>(() => [
    ...(competitor?.excludedNames ?? []),
  ]);
  const [aliasDraft, setAliasDraft] = useState("");
  const [excludedDraft, setExcludedDraft] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function addEntry(list: "aliases" | "excludedNames") {
    const draft = list === "aliases" ? aliasDraft : excludedDraft;
    const trimmed = draft.trim();
    if (!trimmed || isSubmitting) return;
    const current = list === "aliases" ? aliases : excludedNames;
    const next = [...current, trimmed];
    const schema = list === "aliases" ? aliasesSchema : excludedNamesSchema;
    const parsed = schema.safeParse(next);
    if (!parsed.success) {
      setErrors((prev) => ({ ...prev, [list]: parsed.error.issues[0].message }));
      return;
    }
    setErrors((prev) => ({ ...prev, [list]: undefined }));
    if (list === "aliases") {
      setAliases(parsed.data);
      setAliasDraft("");
    } else {
      setExcludedNames(parsed.data);
      setExcludedDraft("");
    }
  }

  function removeEntry(list: "aliases" | "excludedNames", index: number) {
    if (isSubmitting) return;
    setErrors((prev) => ({ ...prev, [list]: undefined }));
    if (list === "aliases") {
      setAliases((current) => current.filter((_, idx) => idx !== index));
    } else {
      setExcludedNames((current) => current.filter((_, idx) => idx !== index));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const trimmedAlias = aliasDraft.trim();
    const trimmedExcluded = excludedDraft.trim();
    const nextAliases = trimmedAlias ? [...aliases, trimmedAlias] : aliases;
    const nextExcluded = trimmedExcluded ? [...excludedNames, trimmedExcluded] : excludedNames;
    const parsed = competitorDetailsFormSchema.safeParse({
      aliases: nextAliases,
      domain,
      ...(nextExcluded.length || competitor?.excludedNames?.length
        ? { excludedNames: nextExcluded }
        : {}),
    });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "domain" || key === "aliases" || key === "excludedNames") {
          nextErrors[key] ??= issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }
    const identityConflict = brandNameIdentityConflict(parsed.data.excludedNames ?? [], {
      domain: parsed.data.domain,
      label: competitor?.label,
    });
    if (identityConflict) {
      setErrors({ excludedNames: BRAND_NAME_IDENTITY_MESSAGE });
      return;
    }
    setErrors({});
    pending.current = true;
    setIsSubmitting(true);
    setMessage(null);
    try {
      await onSave(parsed.data);
      onClose();
      router.refresh();
    } catch (error) {
      if (error instanceof Error && error.message === BRAND_NAME_IDENTITY_MESSAGE) {
        setMessage(t("brandNameIdentityConflict"));
      } else if (error instanceof Error && error.message === BRAND_NAME_OVERLAP_MESSAGE) {
        setMessage(t("brandNameOverlap"));
      } else {
        setMessage(presentSafeActionError(error, sharedErrors, t("saveError")));
      }
    } finally {
      pending.current = false;
      setIsSubmitting(false);
    }
  }

  function close() {
    if (!pending.current && !isSubmitting) onClose();
  }

  return (
    <Modal
      open
      onClose={close}
      title={competitor ? t("editCompetitor") : t("addCompetitor")}
      footer={
        <>
          <Button disabled={isSubmitting} onClick={close} size="sm" variant="secondary">
            {t("cancel")}
          </Button>
          <Button form={formId} loading={isSubmitting} size="sm" type="submit">
            {competitor ? t("saveChanges") : t("addCompetitor")}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" id={formId} onSubmit={submit}>
        <div className="grid gap-1.5 text-[12px] font-medium text-fg">
          <FieldLabel htmlFor={`${formId}-domain`} label={t("domain")} />
          <Input
            aria-label={t("competitorDomain")}
            aria-invalid={Boolean(errors.domain)}
            disabled={isSubmitting}
            id={`${formId}-domain`}
            onChange={(event) => {
              setDomain(event.target.value);
              setErrors((prev) => ({ ...prev, domain: undefined }));
            }}
            placeholder={t("competitorDomainPlaceholder")}
            value={domain}
          />
          {errors.domain ? (
            <span className="text-red-text" role="alert">
              {presentCompetitorValidationMessage(errors.domain, t)}
            </span>
          ) : null}
        </div>
        <NameListSection
          addLabel={tDiscovery("addButton")}
          disabled={isSubmitting}
          error={errors.aliases ? presentCompetitorValidationMessage(errors.aliases, t) : null}
          hint={t("brandAliasesHint")}
          id={`${formId}-aliases`}
          inputLabel={t("competitorBrandAliases")}
          items={aliases}
          label={t("brandAliasesOptional")}
          onAdd={() => addEntry("aliases")}
          onDraftChange={(value) => {
            setAliasDraft(value);
            setErrors((prev) => ({ ...prev, aliases: undefined }));
          }}
          onRemove={(index) => removeEntry("aliases", index)}
          placeholder={t("brandAliasesPlaceholder")}
          value={aliasDraft}
        />
        <NameListSection
          addLabel={tDiscovery("addButton")}
          disabled={isSubmitting}
          error={
            errors.excludedNames
              ? presentCompetitorValidationMessage(errors.excludedNames, t)
              : null
          }
          hint={t("excludedNamesHint")}
          id={`${formId}-excluded`}
          inputLabel={t("competitorExcludedNames")}
          items={excludedNames}
          label={t("excludedNamesOptional")}
          onAdd={() => addEntry("excludedNames")}
          onDraftChange={(value) => {
            setExcludedDraft(value);
            setErrors((prev) => ({ ...prev, excludedNames: undefined }));
          }}
          onRemove={(index) => removeEntry("excludedNames", index)}
          placeholder={t("excludedNamesPlaceholder")}
          value={excludedDraft}
        />
        {message ? (
          <p className="m-0 text-xs text-red-text" role="alert">
            {message}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function NameListSection({
  addLabel,
  disabled,
  error,
  hint,
  id,
  inputLabel,
  items,
  label,
  onAdd,
  onDraftChange,
  onRemove,
  placeholder,
  value,
}: Readonly<{
  addLabel: string;
  disabled: boolean;
  error: string | null;
  hint: string;
  id: string;
  inputLabel: string;
  items: readonly string[];
  label: string;
  onAdd: () => void;
  onDraftChange: (value: string) => void;
  onRemove: (index: number) => void;
  placeholder: string;
  value: string;
}>) {
  return (
    <div className="grid gap-1.5 text-[12px] font-medium text-fg">
      <FieldLabel htmlFor={id} label={label} />
      {items.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item, index) => (
            <InlineToken
              key={item}
              onDismiss={disabled ? undefined : () => onRemove(index)}
              value={item}
            />
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <Input
          aria-label={inputLabel}
          aria-invalid={Boolean(error)}
          disabled={disabled}
          id={id}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            onAdd();
          }}
          placeholder={placeholder}
          value={value}
        />
        <Button
          disabled={disabled || !value.trim()}
          onClick={onAdd}
          size="input"
          type="button"
          variant="secondary"
        >
          {addLabel}
        </Button>
      </div>
      <span className="text-[11px] font-normal text-fg-muted">{hint}</span>
      {error ? (
        <span className="text-red-text" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
