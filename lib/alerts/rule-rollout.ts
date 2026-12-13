import "server-only";

import { aiSearchAlertRulesEnabled } from "@/lib/deployment/deployment";
import { AI_SEARCH_METRIC_CHANGE, SEARCH_PROPERTY_TARGET } from "./schema";

export function assertAlertRuleRollout(condition: string, activating: boolean, target?: string) {
  if (
    activating &&
    (condition === AI_SEARCH_METRIC_CHANGE || target === SEARCH_PROPERTY_TARGET) &&
    !aiSearchAlertRulesEnabled()
  ) {
    throw new Error("AI Search alert rules are not enabled on this deployment.");
  }
}
