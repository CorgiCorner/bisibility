import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { AssistantRun } from "@/lib/generated/prisma/client";
import { AssistantRequestError, assistantProject } from "./access";
import { assistantQuestionText } from "./app-turn";
import { parseAssistantModels } from "./model-config";

/**
 * What the engine needs to answer or continue a stored run. Without `questionId` the latest
 * question of the conversation is the one the run answers.
 */
export async function assistantRunInput(run: AssistantRun, userId: string, questionId?: string) {
  const projectRef = await prisma.project.findUnique({
    where: { id: run.projectId },
    select: { publicId: true },
  });
  if (!projectRef) throw new AssistantRequestError("permission_denied", 404);
  const project = await assistantProject(projectRef.publicId, userId);
  const model = parseAssistantModels(process.env.ASSISTANT_MODELS_JSON)?.find(
    (item) => item.id === run.modelId && item.provider === run.provider,
  );
  if (!model) throw new AssistantRequestError("model_unavailable", 503);
  const [assistantMessage, userMessage] = await Promise.all([
    prisma.assistantMessage.findFirst({
      where: { runId: run.id, role: "assistant" },
      orderBy: { seq: "asc" },
    }),
    prisma.assistantMessage.findFirst({
      where: {
        conversationId: run.conversationId,
        role: "user",
        ...(questionId ? { id: questionId } : {}),
      },
      orderBy: { seq: "desc" },
    }),
  ]);
  const userText = userMessage ? assistantQuestionText(userMessage) : "";
  if (!assistantMessage || !userMessage || !userText)
    throw new AssistantRequestError("invalid_request", 400);
  return { assistantMessage, model, project, userMessage, userText };
}
