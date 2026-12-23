import { appDecisionSchema, appTurnSchema } from "@/lib/assistant/app-schemas";
import { ASSISTANT_PROVIDERS, FUNDING_MODES } from "@/lib/assistant/wire";
import { z } from "zod";
import { noInput, zodInput } from "./operation-input-helpers";

export const assistantEventsQuerySchema = z.object({
  after: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

export const assistantFundingBodySchema = z
  .object({ mode: z.enum(FUNDING_MODES), provider: z.enum(ASSISTANT_PROVIDERS) })
  .strict();

export const assistantInputs = {
  createAssistantTurn: { body: zodInput(appTurnSchema, { keys: "wire" }) },
  decideAssistantToolCall: { body: zodInput(appDecisionSchema, { keys: "wire" }) },
  getAssistantConfig: noInput,
  getAssistantConversation: noInput,
  listAssistantConversations: noInput,
  setAssistantFunding: { body: zodInput(assistantFundingBodySchema, { keys: "wire" }) },
  stopAssistantRun: noInput,
  streamAssistantRunEvents: { query: zodInput(assistantEventsQuerySchema, { keys: "wire" }) },
};
