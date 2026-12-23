import "server-only";
import type { AppTokenPrincipal } from "@/lib/api/app-principal";
import type { AssistantMessage, Prisma } from "@/lib/generated/prisma/client";
import { z } from "zod";
import { AssistantRequestError } from "./access";
import { aiConsentGranted, readFreeQuestions, reserveFreeQuestion } from "./app-extension";
import type { AppScreen } from "./app-schemas";
import { assertAssistantNotKilled } from "./kill-switch";
import type { AssistantErrorCode } from "./wire";

/** What a question from the app carries besides the turn itself. */
export type AppTurn = { principal: AppTokenPrincipal; screen: AppScreen | null };

const textParts = z.array(z.object({ type: z.literal("text"), text: z.string() }));

export function assistantQuestionText(message: Pick<AssistantMessage, "parts">) {
  const parts = textParts.safeParse(message.parts);
  return parts.success ? parts.data.map((part) => part.text).join("") : "";
}

/** Nothing leaves for an AI provider before the person agreed to it by name. */
export async function assertAppConsent(
  tx: Prisma.TransactionClient,
  userId: string,
  provider: string,
) {
  if (!(await aiConsentGranted(userId, provider, tx)))
    throw new AssistantRequestError("consent_required", 403);
}

function refuse(code: AssistantErrorCode): never {
  throw new AssistantRequestError(code, code === "free_paused" ? 503 : 403);
}

/** A question the plan does not cover, answered with the fixed free model and limits. */
export async function freeTurn(
  tx: Prisma.TransactionClient,
  userId: string,
  projectOwnerId: string,
) {
  const view = await readFreeQuestions(tx, { projectOwnerId, userId });
  if (!view) refuse("activation_required");
  if (view.reason || !view.plan) refuse(view.reason ?? "model_unavailable");
  await assertAssistantNotKilled("free", tx);
  return { ...view.plan, credential: null, funding: "free" as const };
}

export async function reserveFreeTurn(
  tx: Prisma.TransactionClient,
  input: { runId: string; userId: string; projectOwnerId: string },
) {
  const refusal = await reserveFreeQuestion(tx, input);
  if (refusal) refuse(refusal);
}

/** Queues the stored run for a worker, in the transaction that stored it. */
export async function storeAppRun(
  tx: Prisma.TransactionClient,
  { principal, screen }: AppTurn,
  runId: string,
  userMessageId: string,
) {
  await tx.assistantAppRun.create({
    data: {
      authTime: principal.authTime,
      authorizationCodeId: principal.authorizationCodeId,
      clientId: principal.clientId,
      context: screen ?? undefined,
      runId,
      scopes: [...principal.scopes],
      userId: principal.userId,
      userMessageId,
    },
  });
}
