"use client";

import { Button } from "@/components/ui/Button";
import { FieldLabel } from "@/components/ui/FieldLabel";
import { inputCompoundControlSizeClassName } from "@/components/ui/input-styles";
import { zodResolver } from "@/lib/forms/zod-resolver";
import { atSiteAuditConcurrencyLimit, type SiteAuditAllowance } from "@/lib/site-audit/allowance";
import { type SiteAuditInput, siteAuditWorkerSchema } from "@/lib/site-audit/schema";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { SiteAuditAllowancePanel, type SiteAuditVerification } from "./SiteAuditAllowancePanel";

export function SiteAuditForm({
  maxPages,
  canRun,
  busy,
  workerEnabled,
  run,
  allowance,
  verification,
  readActiveAudits,
}: Readonly<{
  maxPages: number;
  canRun: boolean;
  busy: boolean;
  workerEnabled: boolean;
  run: (input: SiteAuditInput) => Promise<void>;
  allowance?: SiteAuditAllowance | null;
  verification?: SiteAuditVerification;
  readActiveAudits?: React.ComponentProps<typeof SiteAuditAllowancePanel>["readActiveAudits"];
}>) {
  const t = useTranslations("projectSiteAudit");
  if (maxPages <= 0 && !allowance) {
    return (
      <p className="m-0 mt-4 text-ui-caption text-fg-muted" role="status">
        {t("budgetEmpty")}
      </p>
    );
  }
  return (
    <AuditFields
      busy={busy}
      canRun={canRun}
      limit={maxPages}
      run={run}
      workerEnabled={workerEnabled}
      allowance={allowance}
      verification={verification}
      readActiveAudits={readActiveAudits}
    />
  );
}

function AuditFields({
  busy,
  canRun,
  limit,
  run,
  workerEnabled,
  allowance,
  verification,
  readActiveAudits,
}: Readonly<{
  busy: boolean;
  canRun: boolean;
  limit: number;
  run: (input: SiteAuditInput) => Promise<void>;
  workerEnabled: boolean;
  allowance?: SiteAuditAllowance | null;
  verification?: SiteAuditVerification;
  readActiveAudits?: React.ComponentProps<typeof SiteAuditAllowancePanel>["readActiveAudits"];
}>) {
  const t = useTranslations("projectSiteAudit");
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { isSubmitting },
  } = useForm({
    mode: "onChange",
    resolver: zodResolver(
      siteAuditWorkerSchema.extend({
        maxPages: siteAuditWorkerSchema.shape.maxPages.unwrap().max(limit).default(10),
      }),
    ),
    defaultValues: { maxPages: Math.max(1, Math.min(10, limit)) },
  });
  const pages = register("maxPages", { valueAsNumber: true });
  const value = watch("maxPages");
  const zeroCap = limit <= 0;
  const outOfRange = !zeroCap && (!Number.isInteger(value) || value < 1 || value > limit);
  const disabled = !canRun || busy || atSiteAuditConcurrencyLimit(allowance) || zeroCap;
  return (
    <form
      className="mt-4 grid gap-3"
      onSubmit={handleSubmit((input) => (disabled ? undefined : run(input)))}
    >
      <div className="grid gap-1.5">
        <FieldLabel
          className="text-ui-body font-medium whitespace-nowrap"
          htmlFor="audit-pages"
          label={t("pageLimit")}
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            data-input-shell
            className={`flex w-full items-center gap-2 rounded-control border bg-transparent transition-colors focus-within:border-accent sm:w-44 ${inputCompoundControlSizeClassName} ${
              outOfRange ? "border-red-text" : "border-border-control"
            }`}
          >
            <input
              aria-describedby={outOfRange ? "audit-pages-error" : "audit-pages-help"}
              aria-invalid={outOfRange}
              className="min-w-0 flex-1 [appearance:textfield] bg-transparent p-0 text-ui-body font-medium leading-5 tabular-nums text-fg outline-none disabled:cursor-not-allowed disabled:text-fg-muted [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              disabled={zeroCap}
              id="audit-pages"
              max={allowance ? 100_000 : limit}
              min={1}
              step={1}
              type="number"
              {...pages}
              onBlur={(event) => {
                pages.onBlur(event);
                const next = event.currentTarget.valueAsNumber;
                const clamped = Number.isFinite(next)
                  ? Math.min(allowance ? 100_000 : limit, Math.max(1, Math.trunc(next)))
                  : 1;
                if (clamped !== next) setValue("maxPages", clamped, { shouldValidate: true });
              }}
            />
            <button
              className="shrink-0 cursor-pointer rounded border border-border bg-bg-subtle px-2 py-0.5 text-[11.5px] font-medium leading-4 text-fg-muted transition-colors hover:border-border-control-hover hover:bg-surface-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-45"
              disabled={disabled}
              onClick={() => setValue("maxPages", limit, { shouldValidate: true })}
              type="button"
            >
              {t("maxAction")}
            </button>
          </div>
          <Button
            disabled={disabled}
            loading={isSubmitting}
            loadingLabel={t("running")}
            size="input"
            startIcon={<MagnifyingGlassIcon size={15} weight="regular" />}
            type="submit"
          >
            {t("run")}
          </Button>
        </div>
      </div>
      {outOfRange ? (
        <p className="m-0 text-ui-caption text-red-text" id="audit-pages-error" role="alert">
          {t("pageLimitError", { limit })}
        </p>
      ) : null}
      <div className="grid gap-2 rounded-control border border-border bg-bg-subtle/60 px-3.5 py-2.5">
        <p className="m-0 text-ui-caption text-fg-muted" id="audit-pages-help">
          {t(workerEnabled ? "workerCost" : "cost")}
        </p>
        {allowance ? (
          <SiteAuditAllowancePanel
            allowance={allowance}
            requested={Number.isFinite(value) ? value : 1}
            verification={verification}
            readActiveAudits={readActiveAudits}
          />
        ) : null}
      </div>
    </form>
  );
}
