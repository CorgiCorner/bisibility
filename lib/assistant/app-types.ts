import type { AssistantEffort } from "./effort";
import type { AssistantModel } from "./model-config";
import type { AssistantErrorCode } from "./wire";

/** Fixed model and limits of one free question, with the highest cost they allow. */
export type FreeQuestionPlan = {
  model: AssistantModel;
  effort: AssistantEffort | null;
  maxSteps: number;
  maxOutputTokens: number;
  contextChars: number;
  maxMicroUsd: bigint;
};

export type FreeQuestionView = {
  total: number;
  used: number;
  remaining: number;
  /** Set when the shared monthly budget is used up. */
  resetsAt: Date | null;
  /** Why a question would be refused now, or null. */
  reason: AssistantErrorCode | null;
  plan: FreeQuestionPlan | null;
};

export type AiConsentView = {
  required: boolean;
  granted: boolean;
  currentVersion: string;
  grantedVersion: string | null;
  grantedAt: Date | null;
  providers: { id: string; name: string }[];
};
