import type { AiConsentView, FreeQuestionView } from "@/lib/assistant/app-types";
import type { AssistantErrorCode } from "@/lib/assistant/wire";
import type { Prisma } from "@/lib/generated/prisma/client";

/** The operator of this instance chooses the AI providers and their keys. */
export async function aiConsentGranted(
  _userId: string,
  _provider: string,
  _client?: unknown,
): Promise<boolean> {
  return true;
}

export async function readAiConsent(_userId: string): Promise<AiConsentView> {
  return {
    currentVersion: "",
    granted: true,
    grantedAt: null,
    grantedVersion: null,
    providers: [],
    required: false,
  };
}

export async function appAssistantAvailable(_userId: string, _client?: unknown): Promise<boolean> {
  return true;
}

export async function readFreeQuestions(
  _tx: Prisma.TransactionClient,
  _input: { userId: string; projectOwnerId: string },
): Promise<FreeQuestionView | null> {
  return null;
}

export async function reserveFreeQuestion(
  _tx: Prisma.TransactionClient,
  _input: { runId: string; userId: string; projectOwnerId: string },
): Promise<AssistantErrorCode | null> {
  return "activation_required";
}

export async function freeRunLimits(
  _tx: Prisma.TransactionClient,
  _runId: string,
): Promise<{ contextChars: number; maxSteps: number; reservedMicroUsd: bigint } | null> {
  return null;
}

export async function freeQuestionsPaused(_tx: unknown): Promise<boolean> {
  return true;
}

export async function settleFreeQuestion(
  _tx: Prisma.TransactionClient,
  _runId: string,
  _now?: Date,
): Promise<"open" | "settled" | "released"> {
  return "open";
}

export async function sweepFreeQuestions(): Promise<{ closed: number; expired: number }> {
  return { closed: 0, expired: 0 };
}
