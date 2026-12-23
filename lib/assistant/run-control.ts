import "server-only";
import { prisma } from "@/lib/db/prisma";
import { AssistantRequestError, assistantProject } from "./access";
import { closeAppRun } from "./app-run-close";
import { assistantTransaction } from "./transaction";

const active = new Map<string, AbortController>();
export function registerAssistantRun(id: string, controller: AbortController) {
  if (active.has(id)) throw new AssistantRequestError("conversation_busy", 409);
  active.set(id, controller);
}
export function unregisterAssistantRun(id: string, controller: AbortController) {
  if (active.get(id) === controller) active.delete(id);
}
export async function stopAssistantRun(id: string, userId: string) {
  const run = await prisma.assistantRun.findFirst({
    where: { id, userId },
    select: { id: true, projectId: true, conversationId: true, status: true },
  });
  if (!run) throw new AssistantRequestError("permission_denied", 404);
  const project = await prisma.project.findUnique({
    where: { id: run.projectId },
    select: { publicId: true },
  });
  if (!project) throw new AssistantRequestError("permission_denied", 404);
  await assistantProject(project.publicId, userId);
  await assistantTransaction(async (tx) => {
    const changed = await tx.assistantRun.updateMany({
      where: {
        id,
        userId,
        status: { in: ["pending", "streaming", "awaiting_approval", "running_tool"] },
      },
      data: { status: "cancelled", errorCode: "cancelled", finishedAt: new Date() },
    });
    if (changed.count)
      await tx.assistantConversation.updateMany({
        where: { id: run.conversationId, userId, activeRunId: id },
        data: { activeRunId: null },
      });
    // A run no worker holds ends here; a running one is ended by its worker within seconds.
    if (changed.count) await closeAppRun(tx, id);
  });
  active.get(id)?.abort();
  return { ok: true };
}

const RUN_LIMIT_MS = 120_000;
const CANCEL_POLL_MS = 2_000;

/** Ends one run's work on the time limit, a stored stop, or the caller's own signal. */
export function assistantRunLifetime(id: string, outer?: AbortSignal) {
  const controller = new AbortController();
  registerAssistantRun(id, controller);
  let timedOut = false,
    polling = false;
  const stop = () => controller.abort();
  outer?.addEventListener("abort", stop, { once: true });
  if (outer?.aborted) stop();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, RUN_LIMIT_MS);
  const poll = setInterval(() => {
    if (polling || controller.signal.aborted) return;
    polling = true;
    void prisma.assistantRun
      .findUnique({ where: { id }, select: { status: true } })
      .then((run) => {
        if (!run || run.status === "cancelled") controller.abort();
      })
      .catch(() => controller.abort())
      .finally(() => {
        polling = false;
      });
  }, CANCEL_POLL_MS);
  return {
    abort: stop,
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose() {
      clearTimeout(timer);
      clearInterval(poll);
      outer?.removeEventListener("abort", stop);
      unregisterAssistantRun(id, controller);
    },
  };
}
