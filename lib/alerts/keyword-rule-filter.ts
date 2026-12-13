import type { Prisma } from "@/lib/generated/prisma/client";
import { AI_SEARCH_METRIC_CHANGE, SEARCH_PROPERTY_TARGET } from "./schema";

export const keywordAlertRuleWhere = {
  conditionType: { not: AI_SEARCH_METRIC_CHANGE },
  targetType: { not: SEARCH_PROPERTY_TARGET },
} satisfies Prisma.AlertRuleWhereInput;
