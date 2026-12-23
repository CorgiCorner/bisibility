import "server-only";
import type { AssistantAppRun, AssistantRun, Prisma } from "@/lib/generated/prisma/client";
import { appendRunEvents } from "./app-run-events";
import { assistantRunView } from "./views";
import type { AssistantErrorCode, RunStatus } from "./wire";

const OPEN_RUNS: readonly string[] = [
  "pending",
  "streaming",
  "awaiting_approval",
  "running_tool",
] satisfies RunStatus[];
const OPEN_ATTEMPTS = ["reserved", "dispatched", "pending_settlement", "unknown"];

/** The run is locked before its app row everywhere, in the order the accounting code uses. */
async function lockAppRun(tx: Prisma.TransactionClient, runId: string) {
  await tx.$queryRaw`SELECT id FROM assistant_runs WHERE id = ${runId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "runId" FROM assistant_app_runs WHERE "runId" = ${runId} FOR UPDATE`;
  return tx.assistantAppRun.findUnique({ include: { run: true }, where: { runId } });
}

async function storeEnd(
  tx: Prisma.TransactionClient,
  appRun: AssistantAppRun,
  run: AssistantRun,
  now: Date,
) {
  const view = assistantRunView(run);
  await appendRunEvents(tx, appRun, [
    ...(view.error ? [{ error: view.error, type: "error" as const }] : []),
    { run: view, type: "run.finished" as const },
  ]);
  await tx.assistantAppRun.update({
    data: { finishedAt: now, leaseUntil: null, state: "done" },
    where: { runId: run.id },
  });
  if (run.funding !== "free") return;
  const { settleFreeQuestion } = await import("./app-extension");
  await settleFreeQuestion(tx, run.id, now);
}

/**
 * Ends the stored stream of a run that finished outside its worker: a stop, a lapsed approval, or
 * an answer continued in the browser. A run a worker still holds is left to that worker.
 */
export async function closeAppRun(tx: Prisma.TransactionClient, runId: string, now = new Date()) {
  const known = await tx.assistantAppRun.findUnique({
    select: { state: true },
    where: { runId },
  });
  if (!known || known.state === "done") return false;
  const appRun = await lockAppRun(tx, runId);
  if (!appRun || !["queued", "waiting"].includes(appRun.state)) return false;
  if (OPEN_RUNS.includes(appRun.run.status)) return false;
  await storeEnd(tx, appRun, appRun.run, now);
  return true;
}

/**
 * Fails a run no worker finished: one that waited too long, or whose worker is gone. The model is
 * never called again for it. With a request possibly sent, the outcome and cost stay unknown until
 * the accounting sweep closes the attempt.
 */
export async function failAppRun(
  tx: Prisma.TransactionClient,
  expected: { runId: string; phase: number; state: "queued" | "running" },
  code: AssistantErrorCode,
  now = new Date(),
) {
  const appRun = await lockAppRun(tx, expected.runId);
  if (
    !appRun ||
    appRun.state !== expected.state ||
    appRun.phase !== expected.phase ||
    (appRun.state === "running" && appRun.leaseUntil && appRun.leaseUntil > now)
  )
    return false;
  let run: AssistantRun = appRun.run;
  if (run.status === "awaiting_approval" && expected.state === "running") {
    // The worker stored the outcome and stopped before closing its claim.
    await appendRunEvents(tx, appRun, [{ run: assistantRunView(run), type: "run.finished" }]);
    await tx.assistantAppRun.update({
      data: { leaseUntil: null, state: "waiting" },
      where: { runId: run.id },
    });
    return true;
  }
  if (OPEN_RUNS.includes(run.status)) {
    await tx.assistantToolCall.updateMany({
      data: { status: "unknown" },
      where: { runId: run.id, status: "running" },
    });
    await tx.assistantToolCall.updateMany({
      data: { status: "expired" },
      where: { runId: run.id, status: { in: ["proposed", "approved"] } },
    });
    const sent = await tx.assistantAttempt.count({
      where: { runId: run.id, status: { in: OPEN_ATTEMPTS } },
    });
    run = await tx.assistantRun.update({
      data: sent
        ? {
            costCertainty: "unknown",
            errorCode: "usage_unknown",
            finishedAt: now,
            status: "unknown",
          }
        : { errorCode: code, finishedAt: now, status: "failed" },
      where: { id: run.id },
    });
    await tx.assistantMessage.updateMany({
      data: { partial: true },
      where: { NOT: { parts: { equals: [] } }, role: "assistant", runId: run.id },
    });
    await tx.assistantConversation.updateMany({
      data: { activeRunId: null },
      where: { activeRunId: run.id, id: run.conversationId },
    });
  }
  await storeEnd(tx, appRun, run, now);
  return true;
}
