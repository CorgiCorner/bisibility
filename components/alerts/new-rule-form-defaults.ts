import {
  AI_SEARCH_METRIC_CHANGE,
  AI_SEARCH_RULE_DEFAULTS,
} from "@/lib/alerts/ai-search-rule-params";
import type { AlertRuleView } from "@/lib/alerts/alert-data";
import { type NewRuleForm, type RuleTemplateId, ruleTemplates } from "@/lib/alerts/new-rule-data";

export function newRuleFormDefaults(
  projectId: string,
  templateId: RuleTemplateId,
  rule?: AlertRuleView,
  availableMarketIds?: readonly string[],
  initialCompetitorDomain?: string | null,
): NewRuleForm {
  const template = ruleTemplates[templateId];
  const availableMarkets = availableMarketIds ? new Set(availableMarketIds) : null;

  return {
    channels: rule?.channels ?? [],
    ...(rule?.conditionType === AI_SEARCH_METRIC_CHANGE
      ? (rule.aiSearchParams ?? AI_SEARCH_RULE_DEFAULTS)
      : {}),
    changePct:
      rule?.changePct ??
      (rule?.conditionType === AI_SEARCH_METRIC_CHANGE
        ? AI_SEARCH_RULE_DEFAULTS.changePct
        : template.defaults.changePct),
    competitorDomain:
      rule?.competitorDomain ?? initialCompetitorDomain ?? template.defaults.competitorDomain,
    conditionType: rule?.conditionType ?? template.defaults.conditionType,
    dropPositions: rule?.dropPositions ?? template.defaults.dropPositions,
    enabled: rule?.enabled ?? true,
    marketIds: (rule?.marketIds ?? []).filter((id) => availableMarkets?.has(id) ?? true),
    name: rule?.name ?? template.name,
    projectId,
    ...(rule?.targetKey ? { targetKey: rule.targetKey } : {}),
    recipientIds: rule?.recipientIds ?? [],
    ruleId: rule?.id,
    serpFeature: rule?.serpFeature ?? template.defaults.serpFeature,
    severity: rule?.severity ?? template.severity,
    targetIds: [...(rule?.targetIds ?? template.defaults.targetIds)],
    targetType: rule?.targetType ?? template.defaults.targetType,
    template: templateId,
    thresholdPosition: rule?.thresholdPosition ?? template.defaults.thresholdPosition,
    topN: rule?.topN ?? template.defaults.topN,
  };
}

export function localizedNewRuleFormDefaults(
  projectId: string,
  templateId: RuleTemplateId,
  templateName: string,
  rule?: AlertRuleView,
  availableMarketIds?: readonly string[],
  initialCompetitorDomain?: string | null,
) {
  const defaults = newRuleFormDefaults(
    projectId,
    templateId,
    rule,
    availableMarketIds,
    initialCompetitorDomain,
  );
  return rule ? defaults : { ...defaults, name: templateName };
}
