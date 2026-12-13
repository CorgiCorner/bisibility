import "server-only";

import { prisma } from "@/lib/db/prisma";
import { makePublicId } from "@/lib/db/public-id";
import { Prisma } from "@/lib/generated/prisma/client";
import { addDays, dateFromKey } from "@/lib/search-insights/dates";
import { dimensionKeyHash } from "@/lib/search-insights/keys";
import {
  type AiSearchScope,
  coversAiSearchWindow,
  readAiSearchCoveredDates,
} from "@/lib/search-insights/queries/ai-search";
import { readAiSearchAlertPages } from "@/lib/search-insights/queries/ai-search-alert-pages";
import { aiSearchWindow } from "@/lib/search-insights/queries/ai-search-model";
import {
  AI_SEARCH_ALERT_MAX_ITEMS,
  aiSearchAlertSummary,
  EVIDENCE_MAX_BYTES,
} from "./ai-search-evidence";
import { activeAiSearchAlertProperty } from "./ai-search-property";
import {
  AI_SEARCH_METRIC_CHANGE,
  type AiSearchRuleParams,
  aiSearchRuleParamsSchema,
} from "./ai-search-rule-params";
import { type AlertEvaluationResult, recordAlertEvaluation } from "./alert-evaluation-runs";
import {
  alertSubjectColumns,
  alertSubjectIdentityWhere,
  SEARCH_PROPERTY_ALERT_SUBJECT,
} from "./alert-subject";
import { SEARCH_PROPERTY_TARGET } from "./schema";

type EvaluationScope = AiSearchScope & { end: string };

// Early-finalized AI page data can settle after the sync cutoff has moved on.
const ALERT_PERIOD_LOOKBACK_DAYS = 7;
// Keep bulk statements comfortably below the driver parameter limit.
const ALERT_ITEM_WRITE_BATCH_SIZE = 500;

function newestCoveredPeriod(endCutoff: string, days: number, dates: ReadonlySet<string>) {
  const oldest = addDays(endCutoff, -ALERT_PERIOD_LOOKBACK_DAYS);
  for (let end = endCutoff; end >= oldest; end = addDays(end, -1)) {
    const { current, previous } = aiSearchWindow(end, days);
    if (!previous) return null;
    if (coversAiSearchWindow(dates, { start: previous.start, end })) return { current, previous };
  }
  return null;
}

async function evaluateRule(
  scope: EvaluationScope,
  ruleId: string,
  params: AiSearchRuleParams,
  tx: Prisma.TransactionClient,
): Promise<AlertEvaluationResult> {
  const { pages: dates } = await readAiSearchCoveredDates(
    scope,
    {
      start: addDays(scope.end, 1 - ALERT_PERIOD_LOOKBACK_DAYS - 2 * params.windowDays),
      end: scope.end,
    },
    tx,
  );
  const window = newestCoveredPeriod(scope.end, params.windowDays, dates);
  if (!window) return { outcome: "skipped_incomplete_data" };

  const subject = {
    key: scope.property,
    kind: SEARCH_PROPERTY_ALERT_SUBJECT,
    occurrence: window.current.end,
    scope: scope.searchType,
  } as const;
  const periodEnd = dateFromKey(subject.occurrence);
  const identity = alertSubjectIdentityWhere(ruleId, subject);
  if (!identity) throw new Error("Missing alert occurrence identity.");
  if (
    await tx.triggeredAlert.findFirst({
      where: identity,
      select: { id: true },
    })
  )
    return { outcome: "duplicate_prevented", periodEnd };

  const { hadCandidates, matchingItemCount, pages } = await readAiSearchAlertPages(
    tx,
    scope,
    window,
    params,
    ruleId,
  );
  if (!matchingItemCount) {
    return { outcome: hadCandidates ? "skipped_cooldown_only" : "no_match", periodEnd };
  }

  const payload = aiSearchAlertSummary(window, params, matchingItemCount);
  // Match the database's JSONB text representation, including its UTF-8 bytes and whitespace.
  const [size] = await tx.$queryRaw<{ bytes: number }[]>(
    Prisma.sql`SELECT octet_length(${JSON.stringify(payload)}::text::jsonb::text) AS bytes`,
  );
  const evidenceBytes = size?.bytes;
  if (evidenceBytes === undefined) throw new Error("Missing evidence size.");
  const measured = { evidenceBytes, matchingItemCount, periodEnd };
  if (evidenceBytes > EVIDENCE_MAX_BYTES) {
    return { ...measured, outcome: "failed", errorCode: "evidence_too_large" };
  }

  const [event] = await tx.triggeredAlert.createManyAndReturn({
    data: {
      ...alertSubjectColumns(subject),
      deliveryState: "digest_pending",
      evidenceDirection: params.direction,
      evidenceMetric: params.metric,
      payload,
      publicId: makePublicId("al"),
      ruleId,
    },
    select: { id: true },
    skipDuplicates: true,
  });
  if (!event) return { ...measured, outcome: "duplicate_prevented" };

  const items = pages.slice(0, AI_SEARCH_ALERT_MAX_ITEMS);
  if (items.length !== payload.storedItemCount) throw new Error("Incomplete alert item write.");
  const rows = items.map(({ page, earlier, later, earlierVolume, changeRatio }, index) => ({
    changeRatio,
    earlierValue: earlier,
    earlierVolume,
    itemKey: page,
    itemKeyHash: dimensionKeyHash([page]),
    laterValue: later,
    position: index + 1,
    ruleId,
    subjectScope: subject.scope,
    triggeredAlertId: event.id,
  }));
  for (let offset = 0; offset < rows.length; offset += ALERT_ITEM_WRITE_BATCH_SIZE) {
    await tx.triggeredAlertItem.createMany({
      data: rows.slice(offset, offset + ALERT_ITEM_WRITE_BATCH_SIZE),
    });
  }
  return { ...measured, outcome: "fired", storedItemCount: items.length };
}

function isWriteConflict(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "P2034" || error.code === "40001")
  );
}

async function evaluateWithRetry(scope: EvaluationScope, id: string, params: AiSearchRuleParams) {
  // Coverage and page totals must come from the same committed partition versions.
  const attempt = () =>
    prisma.$transaction((tx) => evaluateRule(scope, id, params, tx), {
      isolationLevel: "RepeatableRead",
      timeout: 15_000,
    });
  try {
    return await attempt();
  } catch (error) {
    if (!isWriteConflict(error)) throw error;
    return attempt();
  }
}

async function loadRules(scope: EvaluationScope) {
  if (!(await activeAiSearchAlertProperty(scope.projectId, scope.property, prisma))) return [];
  return prisma.alertRule.findMany({
    where: {
      conditionType: AI_SEARCH_METRIC_CHANGE,
      enabled: true,
      projectId: scope.projectId,
      targetKey: scope.property,
      targetType: SEARCH_PROPERTY_TARGET,
    },
    select: {
      changePct: true,
      direction: true,
      id: true,
      metric: true,
      minVolume: true,
      publicId: true,
      windowDays: true,
    },
  });
}

export async function evaluateAiSearchMetricChangeAfterSync(scope: EvaluationScope) {
  try {
    for (const { id, publicId, changePct, ...fields } of await loadRules(scope)) {
      const startedAt = new Date();
      const parsed = aiSearchRuleParamsSchema.safeParse({
        ...fields,
        changePct: changePct === null ? null : Number(changePct),
      });
      if (!parsed.success)
        console.warn("[alerts] Invalid AI Search rule parameters", { ruleId: publicId });
      const result: AlertEvaluationResult = parsed.success
        ? await evaluateWithRetry(scope, id, parsed.data).catch((error: unknown) => {
            const code =
              typeof error === "object" &&
              error !== null &&
              "code" in error &&
              typeof error.code === "string" &&
              /^P[0-9]{4}$/u.test(error.code)
                ? error.code
                : undefined;
            console.error("[alerts] AI Search metric change evaluation failed", { code });
            return { outcome: "failed", errorCode: "evaluation_failed" } as const;
          })
        : { outcome: "skipped_invalid_params", errorCode: "invalid_params" };
      await recordAlertEvaluation({
        ...result,
        conditionType: AI_SEARCH_METRIC_CHANGE,
        projectId: scope.projectId,
        propertyKey: scope.property,
        ruleId: id,
        startedAt,
      });
    }
  } catch {
    console.error("[alerts] Could not load AI Search alert rules");
  }
}
