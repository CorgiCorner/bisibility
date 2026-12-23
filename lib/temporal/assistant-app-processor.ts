import "server-only";
import { sweepFreeQuestions } from "../assistant/app-extension";
import { purgeRunEvents } from "../assistant/app-run-events";
import { dispatchAppRuns, hasPendingAppRun } from "../worker-intents/assistant-app";
import { workerIntentPollIntervalMs } from "../worker-intents/realtime";
import { startAssistantAppWorkflow } from "./assistant-app-client";

/** Closes free questions left open by a lost worker and drops old event streams. */
const MAINTENANCE_MS = 10 * 60_000;

/** Its own loop: a person watches the answer, so it never waits for the background syncs. */
export function startAssistantAppProcessor() {
  let active: Promise<unknown> | null = null;
  let again = false;
  let closed = false;
  const run = (check: boolean) => {
    if (closed) return;
    if (active) {
      again ||= !check;
      return;
    }
    active = (async () => {
      if (!check || (await hasPendingAppRun())) await dispatchAppRuns(startAssistantAppWorkflow);
    })()
      .catch(() => console.error("[assistant] app run processor failed"))
      .finally(() => {
        active = null;
        if (again) {
          again = false;
          run(false);
        }
      });
  };
  const timer = setInterval(() => run(true), workerIntentPollIntervalMs());
  timer.unref();
  run(true);
  const clean = () => {
    if (closed) return;
    void Promise.all([sweepFreeQuestions(), purgeRunEvents()]).catch(() =>
      console.error("[assistant] app maintenance failed"),
    );
  };
  const cleanTimer = setInterval(clean, MAINTENANCE_MS);
  cleanTimer.unref();
  return {
    async close() {
      closed = true;
      clearInterval(timer);
      clearInterval(cleanTimer);
      await active;
    },
    wake: () => run(false),
  };
}
