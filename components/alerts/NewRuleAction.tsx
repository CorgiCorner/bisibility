"use client";

import { NewRuleDrawer } from "@/components/alerts/NewRuleDrawer";
import { ProjectReadOnlyTooltip } from "@/components/shell/ProjectWriteModeNotices";
import { useProjectWriteMode } from "@/components/shell/ProjectWriteModeProvider";
import { Button } from "@/components/ui/Button";
import type { AlertActionHandlers, AlertTargetOptions } from "@/lib/alerts/alert-data";
import type { RuleTemplateId } from "@/lib/alerts/new-rule-data";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type NewRuleActionProps = {
  actions: Pick<
    AlertActionHandlers,
    | "createAlertRuleAction"
    | "deleteWebhookEndpointAction"
    | "testWebhookEndpointAction"
    | "updateAlertRuleAction"
    | "upsertWebhookEndpointAction"
  >;
  canManage: boolean;
  initialCompetitorDomain?: string | null;
  initialOpen?: boolean;
  initialTemplate?: RuleTemplateId;
  label?: string;
  projectDomain?: string | null;
  projectId: string;
  targets: AlertTargetOptions;
};

export function NewRuleAction({
  actions,
  canManage,
  initialCompetitorDomain,
  initialOpen = false,
  initialTemplate,
  label,
  projectDomain,
  projectId,
  targets,
}: Readonly<NewRuleActionProps>) {
  const t = useTranslations("projectAlerts.drawer");
  const router = useRouter();
  const { readOnly } = useProjectWriteMode();
  const prefillKey = initialOpen
    ? `${projectId}:${initialTemplate ?? ""}:${initialCompetitorDomain ?? ""}`
    : null;
  const [open, setOpen] = useState(() => Boolean(initialOpen && !readOnly));
  const [manualMode, setManualMode] = useState(false);
  const [consumedKey, setConsumedKey] = useState<string | null>(() =>
    initialOpen && !readOnly ? prefillKey : null,
  );
  const resolvedProjectDomain = projectDomain ?? targets.projectDomain;

  useEffect(() => {
    if (!prefillKey && consumedKey !== null) {
      setConsumedKey(null);
      return;
    }
    if (readOnly || !prefillKey || prefillKey === consumedKey) return;
    setManualMode(false);
    setConsumedKey(prefillKey);
    setOpen(true);
  }, [consumedKey, prefillKey, readOnly]);

  function clearPrefillParams() {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("newRule") && !params.has("competitor")) return;
    params.delete("newRule");
    params.delete("competitor");
    const next = params.toString();
    router.replace(next ? `${window.location.pathname}?${next}` : window.location.pathname, {
      scroll: false,
    });
  }

  return (
    <>
      <ProjectReadOnlyTooltip>
        <Button
          className="shrink-0"
          disabled={readOnly}
          onClick={() => {
            setManualMode(true);
            setOpen(true);
          }}
          size="sm"
          startIcon={<Plus aria-hidden size={14} weight="regular" />}
          type="button"
        >
          {label ?? t("newAction")}
        </Button>
      </ProjectReadOnlyTooltip>
      <NewRuleDrawer
        actions={actions}
        canManageEndpoints={canManage}
        initialCompetitorDomain={manualMode ? undefined : initialCompetitorDomain}
        initialTemplate={manualMode ? undefined : initialTemplate}
        onClose={() => {
          setOpen(false);
          setManualMode(true);
          clearPrefillParams();
        }}
        open={open}
        projectDomain={resolvedProjectDomain}
        projectId={projectId}
        targets={targets}
      />
    </>
  );
}
