"use client";

import { AlertSeveritySelect } from "@/components/alerts/AlertSeveritySelect";
import { NewRuleDeliveryFields } from "@/components/alerts/NewRuleDeliveryFields";
import { TemplatePicker } from "@/components/alerts/NewRuleDrawerControls";
import { NewRuleDrawerFooter } from "@/components/alerts/NewRuleDrawerFooter";
import { CurrentRulePreview, RuleSaveStatus } from "@/components/alerts/NewRuleMarketFields";
import { localizedNewRuleFormDefaults } from "@/components/alerts/new-rule-form-defaults";
import { readRuleSaveOutcome } from "@/components/alerts/new-rule-save-outcome";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Sheet } from "@/components/ui/Sheet";
import {
  AI_SEARCH_METRIC_CHANGE,
  AI_SEARCH_RULE_DEFAULTS,
  type AiSearchDirection,
  type AiSearchMetric,
} from "@/lib/alerts/ai-search-rule-params";
import type {
  AlertActionHandlers,
  AlertRuleView,
  AlertTargetOptions,
} from "@/lib/alerts/alert-data";
import {
  type NewRuleForm,
  newRuleSchema,
  type RuleTemplateId,
  ruleTemplatesForDomain,
} from "@/lib/alerts/new-rule-data";
import { makePublicId } from "@/lib/db/public-id";
import { useZodForm } from "@/lib/forms/use-zod-form";
import { actionErrorMessage } from "@/lib/ui/action-error";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { NewRuleSubjectFields } from "./NewRuleSubjectFields";
import {
  changeNewRuleCondition,
  clearAiSearchFields,
  newRuleValidationMessage,
} from "./new-rule-condition-fields";
import { RuleDrawerCloseConfirm } from "./RuleDrawerCloseConfirm";
import { RuleNameField } from "./RuleNameField";

type NewRuleDrawerProps = {
  actions: Pick<
    AlertActionHandlers,
    | "createAlertRuleAction"
    | "deleteWebhookEndpointAction"
    | "testWebhookEndpointAction"
    | "updateAlertRuleAction"
    | "upsertWebhookEndpointAction"
  >;
  canManageEndpoints: boolean;
  initialCompetitorDomain?: string | null;
  initialRule?: AlertRuleView;
  initialTemplate?: RuleTemplateId;
  onClose: () => void;
  open: boolean;
  projectDomain?: string | null;
  projectId: string;
  targets: AlertTargetOptions;
};
export function NewRuleDrawer({
  actions,
  canManageEndpoints,
  initialCompetitorDomain,
  initialRule,
  initialTemplate = "slipped",
  onClose,
  open,
  projectDomain,
  projectId,
  targets,
}: Readonly<NewRuleDrawerProps>) {
  const t = useTranslations("projectAlerts.drawer");
  const aiSearchCopy = useTranslations("projectAlerts.feed.aiSearch");
  const router = useRouter();
  const [confirmClose, setConfirmClose] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionWarning, setActionWarning] = useState<string | null>(null);
  const [persistedRule, setPersistedRule] = useState<NewRuleForm | null>(null);
  const availableMarketIds = targets.markets.map((market) => market.id);
  const initialDefaults = () =>
    localizedNewRuleFormDefaults(
      projectId,
      initialTemplate,
      t("templateName", { template: initialTemplate }),
      initialRule,
      availableMarketIds,
      initialCompetitorDomain,
    );
  const form = useZodForm<NewRuleForm>(newRuleSchema, {
    defaultValues: initialDefaults(),
  });
  const {
    formState: { errors, isSubmitting, isDirty },
    handleSubmit,
    register,
    reset,
    setValue,
    watch,
  } = form;
  const templates = ruleTemplatesForDomain(projectDomain);
  const selectedId = watch("template");
  const selectedSeverity = watch("severity");
  const conditionType = watch("conditionType");
  const isAiSearch = conditionType === AI_SEARCH_METRIC_CHANGE;
  const properties = targets.aiSearchProperties ?? [];
  const isEdit = Boolean(initialRule || watch("ruleId"));
  const { readOnly } = useProjectWriteMode();
  const formRef = useRef<HTMLFormElement>(null);
  const requestId = useRef<string | null>(null);
  const nameEdited = useRef(Boolean(initialRule));
  const wasOpen = useRef(open);

  function resetDraft() {
    setConfirmClose(false);
    setActionError(null);
    setActionWarning(null);
    setPersistedRule(null);
    requestId.current = null;
    nameEdited.current = Boolean(initialRule);
    reset(initialDefaults());
  }

  useEffect(() => {
    if (open && !wasOpen.current) resetDraft();
    wasOpen.current = open;
  });

  function changeAiSearchChoices(metric: AiSearchMetric, direction: AiSearchDirection) {
    const validate = { shouldDirty: true, shouldValidate: true };
    setValue("metric", metric, validate);
    setValue("direction", direction, validate);
    if (!nameEdited.current)
      setValue("name", aiSearchCopy("title", { metric, direction }), validate);
    void form.trigger("changePct");
  }

  function handleClose() {
    resetDraft();
    onClose();
  }

  function selectTemplate(templateId: RuleTemplateId) {
    const next = templates[templateId];
    if (next.disabled) return;
    if (isAiSearch) clearAiSearchFields(setValue);
    nameEdited.current = false;
    const validate = { shouldDirty: true, shouldValidate: true };
    setValue("template", templateId, { shouldDirty: true });
    setValue("name", t("templateName", { template: templateId }), validate);
    setValue("severity", next.severity, validate);
    for (const [key, value] of Object.entries(next.defaults)) {
      setValue(key as keyof NewRuleForm, value, validate);
    }
  }

  function changeCondition(value: NewRuleForm["conditionType"]) {
    changeNewRuleCondition(setValue, value, isAiSearch, properties, () =>
      changeAiSearchChoices(AI_SEARCH_RULE_DEFAULTS.metric, AI_SEARCH_RULE_DEFAULTS.direction),
    );
  }

  async function save(values: NewRuleForm) {
    if (readOnly) return;
    setActionError(null);
    setActionWarning(null);
    if (
      values.conditionType === AI_SEARCH_METRIC_CHANGE &&
      (!values.targetKey || !properties.includes(values.targetKey))
    ) {
      form.setError("targetKey", { type: "validate" });
      return;
    }
    // biome-ignore format: compact submit dispatch keeps NewRuleDrawer under max-lines.
    try {
      if (!values.ruleId && !requestId.current) requestId.current = makePublicId("alr");
      const result = await (values.ruleId ? actions.updateAlertRuleAction(values) : actions.createAlertRuleAction({ ...values, requestId: requestId.current }));
      const outcome = readRuleSaveOutcome(result, projectId, t("alreadyCreated"));
      if (outcome.kind === "error") {
        setActionError(
          outcome.message === "Choose an active website property."
            ? t("aiSearch.activePropertyRequired")
            : outcome.message,
        );
        return;
      }
      if (outcome.kind === "stay") {
        if (outcome.ruleId) setValue("ruleId", outcome.ruleId);
        setPersistedRule(outcome.persisted);
        setActionWarning(outcome.warning);
        router.refresh();
        return;
      }
      handleClose();
      router.refresh();
    } catch (error) {
      setPersistedRule(null);
      setActionError(values.ruleId ? actionErrorMessage(error, t("saveError")) : t("saveError"));
      router.refresh();
    }
  }

  function submitWithEnabled(enabled: boolean) {
    setValue("enabled", enabled);
    formRef.current?.requestSubmit();
  }

  return (
    <Sheet
      footer={
        <NewRuleDrawerFooter
          inputSized={isAiSearch}
          isEdit={isEdit}
          isSubmitting={isSubmitting}
          onSubmitWithEnabled={submitWithEnabled}
          readOnly={readOnly}
        />
      }
      onClose={() => {
        if (isDirty || isSubmitting) setConfirmClose(true);
        else handleClose();
      }}
      open={open}
      title={
        <span className="block">
          {isEdit ? t("editTitle") : t("newTitle")}
          {isAiSearch ? null : (
            <span className="mt-[3px] block text-[13px] font-normal tracking-normal text-fg-muted">
              {t("intro")}
            </span>
          )}
        </span>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate={isAiSearch}
        onSubmit={handleSubmit(save, (invalid) =>
          setActionError(newRuleValidationMessage(invalid, t, watch())),
        )}
        ref={formRef}
      >
        <input type="hidden" {...register("projectId")} />
        <input type="hidden" {...register("ruleId")} />
        <input type="hidden" {...register("severity")} />
        <input type="hidden" {...register("template")} />
        {!(isEdit && isAiSearch) ? (
          <TemplatePicker onSelect={selectTemplate} selectedId={selectedId} />
        ) : null}
        <RuleNameField
          error={errors.name}
          onEdit={() => {
            nameEdited.current = true;
          }}
          register={register}
        />
        <AlertSeveritySelect
          onChange={(value) =>
            setValue("severity", value, { shouldDirty: true, shouldValidate: true })
          }
          value={selectedSeverity}
        />
        <NewRuleSubjectFields
          form={form}
          isEdit={isEdit}
          onConditionChange={changeCondition}
          onChoiceChange={changeAiSearchChoices}
          targets={targets}
        />
        <NewRuleDeliveryFields
          deleteWebhookEndpointAction={
            canManageEndpoints ? actions.deleteWebhookEndpointAction : undefined
          }
          projectId={projectId}
          setValue={setValue}
          targets={targets}
          testWebhookEndpointAction={
            canManageEndpoints ? actions.testWebhookEndpointAction : undefined
          }
          upsertWebhookEndpointAction={
            canManageEndpoints ? actions.upsertWebhookEndpointAction : undefined
          }
          watch={watch}
        />
        <RuleSaveStatus
          actionError={actionError}
          actionWarning={actionWarning}
          persistedRule={persistedRule}
          projectDomain={projectDomain}
          savedHeading={t("savedRule")}
          targets={targets}
        />
        {isAiSearch ? null : (
          <CurrentRulePreview projectDomain={projectDomain} targets={targets} values={watch()} />
        )}
      </form>
      <RuleDrawerCloseConfirm
        open={confirmClose}
        pending={isSubmitting}
        onCancel={() => setConfirmClose(false)}
        onDiscard={handleClose}
      />
    </Sheet>
  );
}
