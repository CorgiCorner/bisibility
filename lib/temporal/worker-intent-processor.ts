import "server-only";
import { sweepAchievementMail } from "../achievements/mail";
import { sweepAchievementFacts } from "../achievements/process";
import { processPendingAlertEvaluationIntents } from "../alerts/evaluation-intent";
import { prisma } from "../db/prisma";
import { produceDueRecurringMonitors } from "../local-monitor-recurring/producer";
import { redactOpsText } from "../ops/redact-text";
import { reconcileRequestedSearchInsightsSyncs } from "../search-insights/sync/requested-sync-reconciler";
import { dispatchModelPlaygroundIntents } from "../worker-intents/model-playground";
import { hasPendingWorkerIntent } from "../worker-intents/pending-probe";
import { subscribeToWorkerIntents, workerIntentPollIntervalMs } from "../worker-intents/realtime";
import { dispatchAiTrackingIntents } from "./ai-tracking-intent-dispatch";
import { enqueueAlertDeliveries } from "./alert-delivery-client";
import { startAssistantAppProcessor } from "./assistant-app-processor";
import { dispatchLocalMonitorIntents } from "./local-monitor-intent-dispatch";
import { startModelPlaygroundWorkflow } from "./model-playground-client";
import { dispatchProviderComparisonIntents } from "./provider-comparison-intents";
import { dispatchQueuedRankCheckRunIntents } from "./rank-run-intent-dispatch";
import { dispatchFirstTrafficSyncIntent } from "./traffic-intent-dispatch";
import { sweepWelcomeFollowupIntents } from "./welcome-intent-processor";

type SweepOptions = {
  processAlertEvaluations?: typeof processPendingAlertEvaluationIntents;
  produceLocalMonitors?: typeof produceDueRecurringMonitors;
  dispatchLocalMonitors?: typeof dispatchLocalMonitorIntents;
  dispatchComparisons?: typeof dispatchProviderComparisonIntents;
  dispatchPlayground?: () => Promise<{ started: number }>;
  dispatchTracking?: typeof dispatchAiTrackingIntents;
  dispatchRankRuns?: typeof dispatchQueuedRankCheckRunIntents;
  dispatchTraffic?: typeof dispatchFirstTrafficSyncIntent;
  reconcileSearchInsights?: typeof reconcileRequestedSearchInsightsSyncs;
  sweepWelcome?: typeof sweepWelcomeFollowupIntents;
  sweepAchievements?: typeof sweepAchievementFacts;
  sweepAchievementMail?: typeof sweepAchievementMail;
};

export async function sweepWorkerIntents(options: SweepOptions = {}) {
  // A person is usually waiting on a rank run, so it goes before the background syncs.
  const rankRuns = await (options.dispatchRankRuns ?? dispatchQueuedRankCheckRunIntents)();
  const playground = await (
    options.dispatchPlayground ??
    (() => dispatchModelPlaygroundIntents(prisma, startModelPlaygroundWorkflow))
  )().catch(() => ({ started: 0 }));
  const alertEvaluations = await (
    options.processAlertEvaluations ?? processPendingAlertEvaluationIntents
  )().catch((error: unknown) => {
    console.error("[alerts] evaluation intent sweep failed", { error: redactOpsText(error) });
    return { failed: 1, immediateAlertIds: [] as string[], processed: 0 };
  });
  if (alertEvaluations.immediateAlertIds.length > 0) {
    await enqueueAlertDeliveries(alertEvaluations.immediateAlertIds).catch(() => undefined);
  }
  const localRecurring = await (options.produceLocalMonitors ?? produceDueRecurringMonitors)();
  const localMonitors = await (options.dispatchLocalMonitors ?? dispatchLocalMonitorIntents)();
  const comparisons = await (options.dispatchComparisons ?? dispatchProviderComparisonIntents)();
  const tracking = await (options.dispatchTracking ?? dispatchAiTrackingIntents)();
  const search = await (options.reconcileSearchInsights ?? reconcileRequestedSearchInsightsSyncs)();
  const traffic = await (options.dispatchTraffic ?? dispatchFirstTrafficSyncIntent)();
  for (const sweep of [
    options.sweepAchievements ?? sweepAchievementFacts,
    options.sweepAchievementMail ?? sweepAchievementMail,
  ]) {
    try {
      await sweep();
    } catch {
      console.error("[achievements] intent sweep failed");
    }
  }
  const welcome = await (options.sweepWelcome ?? sweepWelcomeFollowupIntents)();
  return {
    rankRuns,
    playground,
    alertEvaluations,
    localRecurring,
    localMonitors,
    comparisons,
    tracking,
    search,
    traffic,
    welcome,
  };
}

export function startWorkerIntentProcessor() {
  let active: Promise<unknown> | null = null;
  let closed = false;
  const runSweep = () => {
    if (closed || active) return;
    active = sweepWorkerIntents()
      .catch(() => console.error("[worker-intents] sweep failed"))
      .finally(() => {
        active = null;
      });
  };
  const poll = async () => {
    if (closed || active) return;
    try {
      if (await hasPendingWorkerIntent()) runSweep();
    } catch {
      console.error("[worker-intents] pending probe failed");
    }
  };
  const assistant = startAssistantAppProcessor();
  const subscription = subscribeToWorkerIntents((kind) =>
    kind === "assistant_app_run" ? assistant.wake() : runSweep(),
  );
  const timer = setInterval(() => void poll(), workerIntentPollIntervalMs());
  timer.unref();
  void poll();

  return {
    async close() {
      closed = true;
      clearInterval(timer);
      subscription?.close();
      await Promise.all([active, assistant.close()]);
    },
  };
}
