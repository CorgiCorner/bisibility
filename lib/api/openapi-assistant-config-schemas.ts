import { ASSISTANT_EFFORTS } from "@/lib/assistant/effort";
import { FUNDING_MODES } from "@/lib/assistant/wire";
import {
  boolean,
  cost,
  effort,
  fundingMode,
  integer,
  list,
  named,
  nullable,
  nullableCost,
  nullableString,
  nullableTime,
  object,
  provider,
  reason,
  ref,
  string,
  value,
} from "./openapi-assistant-parts";
import { openEnum } from "./openapi-sdk-schema";

export const assistantConfigSchemas = {
  AssistantConfig: object({
    consent: named("AssistantConsentState", { granted: boolean, required: boolean }),
    credits_enabled: boolean,
    defaults: named("AssistantDefaults", {
      funding: nullable(named("AssistantDefaultFunding", { mode: fundingMode, provider })),
      model_id: nullableString,
    }),
    enabled: { ...boolean, description: "False hides the assistant; reason says why." },
    free: nullable(
      named("AssistantFreeQuestions", {
        remaining: integer,
        resets_at: {
          ...nullableTime,
          description: "Set when the shared monthly budget is used up.",
        },
        total: { ...integer, description: "Questions one person gets in total." },
        used: integer,
      }),
    ),
    funding: list(ref("AssistantFundingOption")),
    funding_preference: list(
      named("AssistantFundingPreference", {
        mode: value(FUNDING_MODES, "AssistantStoredFundingMode"),
        provider,
      }),
    ),
    limits: named("AssistantLimits", { max_steps: integer, max_user_text_chars: integer }),
    models: list(ref("AssistantModel")),
    project: named("AssistantProject", {
      name: string,
      public_id: string,
      read_only: boolean,
      role: string,
    }),
    reason,
    starters: list(named("AssistantStarter", { id: string, label: string, prompt: string })),
  }),
  AssistantFundingOption: object({
    available: boolean,
    credential: nullable(
      named("AssistantOwnKey", {
        id: string,
        last4: string,
        status: value(["active", "invalid"], "AssistantOwnKeyStatus"),
      }),
    ),
    mode: fundingMode,
    provider,
    reason,
    usage: nullable(
      named(
        "AssistantCreditUsage",
        { held_cents: cost, limit_cents: nullableCost, used_cents: cost },
        ["held_cents"],
      ),
    ),
  }),
  AssistantModel: object({
    default_effort: {
      enum: [...ASSISTANT_EFFORTS, null],
      type: ["string", "null"],
      ...openEnum("AssistantDefaultEffort"),
    },
    efforts: list(effort),
    id: string,
    label: string,
    max_output_tokens: integer,
    provider,
    tool_use: boolean,
  }),
};
