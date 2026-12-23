import "server-only";
import type { AssistantRun } from "@/lib/generated/prisma/client";
import { closeAppRun } from "./app-run-close";
import { assistantTransaction } from "./transaction";
import type { AssistantErrorCode, RunStatus } from "./wire";

type FinishInput = {
  run: Pick<AssistantRun, "id" | "conversationId">;
  assistantMessage: { id: string };
  principal: { userId: string };
};

/** Stores the outcome of a run, or of the part of it before a tool approval. */
export async function finishAssistantRun(
  input: FinishInput,
  status: RunStatus,
  error: AssistantErrorCode | null,
  text: string,
  partial: boolean,
  usageUnknown = false,
) {
  return assistantTransaction(async (tx) => {
    const current = await tx.assistantRun.findUniqueOrThrow({ where: { id: input.run.id } });
    // Only the stop endpoint marks the run cancelled; a dropped connection stays unknown.
    const explicitStop = current.status === "cancelled";
    const finalStatus =
      explicitStop && (status !== "unknown" || usageUnknown) ? "cancelled" : status;
    const finalError = finalStatus === "cancelled" ? "cancelled" : error;
    const generated =
      text.length > 0 || (await tx.assistantToolCall.count({ where: { runId: input.run.id } })) > 0;
    await tx.assistantMessage.update({
      where: { id: input.assistantMessage.id },
      data: {
        parts: text ? [{ type: "text", text }] : [],
        partial: generated && (partial || finalStatus === "cancelled"),
      },
    });
    const run = await tx.assistantRun.update({
      where: { id: input.run.id },
      data: {
        status: finalStatus,
        errorCode: finalError,
        finishedAt: finalStatus === "awaiting_approval" ? null : new Date(),
        ...(finalStatus === "unknown" || usageUnknown ? { costCertainty: "unknown" } : {}),
      },
    });
    if (finalStatus !== "awaiting_approval")
      await tx.assistantConversation.updateMany({
        where: {
          id: input.run.conversationId,
          userId: input.principal.userId,
          activeRunId: input.run.id,
        },
        data: { activeRunId: null },
      });
    // An app run answered here because its approval was given in the browser.
    if (finalStatus !== "awaiting_approval") await closeAppRun(tx, input.run.id);
    return run;
  });
}
