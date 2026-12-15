"use client";

import { NewRuleAction } from "@/components/alerts/NewRuleAction";
import type { AlertActionHandlers, AlertTargetOptions } from "@/lib/alerts/alert-data";
import type { RuleTemplateId } from "@/lib/alerts/new-rule-data";

type AlertsLiveToolbarProps = {
  actions: AlertActionHandlers;
  canCreate: boolean;
  canManage: boolean;
  initialCompetitorDomain?: string | null;
  initialOpen?: boolean;
  initialTemplate?: RuleTemplateId;
  projectDomain?: string | null;
  projectId: string;
  targets: AlertTargetOptions;
};

export function AlertsLiveToolbar({
  actions,
  canCreate,
  canManage,
  initialCompetitorDomain,
  initialOpen = false,
  initialTemplate,
  projectDomain,
  projectId,
  targets,
}: Readonly<AlertsLiveToolbarProps>) {
  if (!canCreate) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <NewRuleAction
        actions={actions}
        canManage={canManage}
        initialCompetitorDomain={initialCompetitorDomain}
        initialOpen={initialOpen}
        initialTemplate={initialTemplate}
        projectDomain={projectDomain ?? targets.projectDomain}
        projectId={projectId}
        targets={targets}
      />
    </div>
  );
}
