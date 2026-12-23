import { APP_SCREEN_TYPES } from "@/lib/assistant/app-schemas";
import { ASSISTANT_EFFORTS } from "@/lib/assistant/effort";
import {
  ASSISTANT_ERROR_CODES,
  ASSISTANT_PROVIDERS,
  FUNDING_MODES,
  MAX_USER_TEXT_CHARS,
  RUN_STATUSES,
  TOOL_CALL_STATUSES,
  TOOL_CATEGORIES,
} from "@/lib/assistant/wire";
import { assistantConfigSchemas } from "./openapi-assistant-config-schemas";
import {
  boolean,
  choice,
  fundingMode,
  integer,
  list,
  named,
  nullable,
  nullableCents,
  nullableCost,
  nullableString,
  nullableTime,
  object,
  opaqueId,
  type Properties,
  provider,
  ref,
  string,
  time,
  value,
} from "./openapi-assistant-parts";
import { closedEnum, openEnum, sdkName, taggedUnion, usdCents } from "./openapi-sdk-schema";

const conversationSchemas = {
  AssistantConversation: object({
    active_run_id: nullableString,
    id: string,
    messages: list(ref("AssistantMessage")),
    project_public_id: string,
    runs: list(ref("AssistantRun")),
    title: string,
  }),
  AssistantConversationSummary: object({
    id: string,
    pending_approvals: integer,
    status: {
      enum: [...RUN_STATUSES, null],
      type: ["string", "null"],
      ...openEnum("AssistantConversationStatus"),
    },
    title: string,
    updated_at: time,
  }),
  AssistantError: object({
    code: value(ASSISTANT_ERROR_CODES, "AssistantErrorCode"),
    message: string,
  }),
  AssistantMessage: object({
    created_at: time,
    id: string,
    partial: boolean,
    parts: list({
      oneOf: [
        named("AssistantTextPart", { text: string, type: { const: "text", type: "string" } }),
        named("AssistantToolPart", {
          call: ref("AssistantToolCall"),
          type: { const: "tool", type: "string" },
        }),
        named("AssistantNoticePart", {
          code: value(ASSISTANT_ERROR_CODES, "AssistantErrorCode"),
          message: string,
          type: { const: "notice", type: "string" },
        }),
      ],
      ...sdkName("AssistantMessagePart"),
      ...taggedUnion("type", ["text", "tool", "notice"]),
    }),
    role: value(["user", "assistant"], "AssistantMessageRole"),
    run_id: nullableString,
    seq: integer,
  }),
  AssistantRun: object({
    error: nullable(ref("AssistantError")),
    finished_at: nullableTime,
    funding: fundingMode,
    id: string,
    last_seq: {
      description:
        "Number of the last stored event. Null for a run answered in the browser, which has no event stream.",
      type: ["integer", "null"],
    },
    model_id: string,
    provider,
    started_at: time,
    status: value(RUN_STATUSES, "AssistantRunStatus"),
    usage: nullable(
      named("AssistantRunUsage", {
        certainty: value(["measured", "estimated", "unknown"], "AssistantUsageCertainty"),
        charged_cents: nullableCost,
        cost_cents: nullableCost,
        input_tokens: integer,
        output_tokens: integer,
      }),
    ),
    usage_uncertain: boolean,
  }),
  AssistantToolCall: object({
    args_hash: { ...nullableString, description: "Present while the call waits for a decision." },
    args_preview: list(named("AssistantArgumentPreview", { label: string, value: string })),
    category: value(TOOL_CATEGORIES, "AssistantToolCategory"),
    error: nullable(ref("AssistantError")),
    estimated_cost_cents: nullableCents,
    expires_at: nullableTime,
    id: string,
    max_cost_cents: nullableCents,
    result: nullable(
      named("AssistantToolResult", {
        job: nullable(
          named("AssistantToolJob", { href: nullableString, id: string, status: string }),
        ),
        link: nullable(named("AssistantToolLink", { href: string, label: string })),
        summary: string,
      }),
    ),
    status: value(TOOL_CALL_STATUSES, "AssistantToolCallStatus"),
    summary: string,
    target: nullableString,
    title: string,
    tool_funding: nullableString,
    tool_name: string,
  }),
};

const event = (name: string, type: string, properties: Properties) =>
  named(name, { ...properties, seq: integer, type: { const: type, type: "string" } });

const requestSchemas = {
  AssistantFundingChoice: object({
    mode: value(FUNDING_MODES, "AssistantStoredFundingMode"),
    provider,
  }),
  AssistantFundingRequest: {
    ...object({
      mode: choice(FUNDING_MODES, "AssistantFundingModeInput"),
      provider: choice(ASSISTANT_PROVIDERS, "AssistantProviderInput"),
    }),
    additionalProperties: false,
  },
  AssistantRunEvent: {
    description: "One line of the event stream. Skip a line whose type you do not know.",
    oneOf: [
      event("AssistantRunStartedEvent", "run.started", {
        assistant_message_id: string,
        conversation_id: string,
        run: ref("AssistantRunState"),
        user_message: nullable(ref("AssistantMessage")),
      }),
      event("AssistantTextDeltaEvent", "text.delta", { delta: string, message_id: string }),
      event("AssistantToolUpdatedEvent", "tool.updated", {
        call: ref("AssistantToolCall"),
        message_id: string,
      }),
      event("AssistantRunUpdatedEvent", "run.updated", { run: ref("AssistantRunState") }),
      event("AssistantErrorEvent", "error", { error: ref("AssistantError") }),
      event("AssistantRunFinishedEvent", "run.finished", { run: ref("AssistantRunState") }),
      event("AssistantHeartbeatEvent", "heartbeat", {}),
    ],
    ...taggedUnion("type", [
      "runStarted",
      "textDelta",
      "toolUpdated",
      "runUpdated",
      "error",
      "runFinished",
      "heartbeat",
    ]),
  },
  AssistantRunState: {
    ...conversationSchemas.AssistantRun,
    description: "The run inside an event. The number of the event replaces last_seq.",
    properties: Object.fromEntries(
      Object.entries(conversationSchemas.AssistantRun.properties).filter(
        ([name]) => name !== "last_seq",
      ),
    ),
    required: conversationSchemas.AssistantRun.required.filter((name) => name !== "last_seq"),
  },
  AssistantRunStopped: object({ run: ref("AssistantRun") }),
  AssistantToolDecision: object({
    run: ref("AssistantRun"),
    tool_call: ref("AssistantToolCall"),
  }),
  AssistantToolDecisionRequest: {
    ...object({
      args_hash: { pattern: "^[a-f0-9]{64}$", type: "string" },
      decision: choice(["approve", "deny"], "AssistantToolDecisionInput"),
      max_cost_cents: { minimum: 0, type: ["integer", "null"], ...usdCents },
      request_id: { format: "uuid", type: "string" },
    }),
    additionalProperties: false,
  },
  AssistantTurn: object({
    conversation_id: string,
    replayed: { ...boolean, description: "True when this request_id already created the run." },
    run: ref("AssistantRun"),
  }),
  AssistantTurnRequest: {
    additionalProperties: false,
    description: "Send exactly one of text and retry_of_run_id.",
    properties: {
      context: nullable({
        ...named("AssistantScreenContext", {
          id: opaqueId,
          type: choice(APP_SCREEN_TYPES, "AssistantScreenType"),
        }),
        additionalProperties: false,
        description:
          "What the person is looking at: the public ID of a keyword, site audit or triggered alert, or the project ID for a domain. The server reads the object itself.",
      }),
      conversation_id: { ...opaqueId, type: ["string", "null"] },
      effort: {
        enum: [...ASSISTANT_EFFORTS, null],
        type: ["string", "null"],
        ...closedEnum("AssistantEffortInput"),
      },
      max_output_tokens: { maximum: 10_000_000, minimum: 1, type: ["integer", "null"] },
      model_id: { maxLength: 100, minLength: 1, type: ["string", "null"] },
      request_id: {
        description: "New for each question. Repeating it returns the same run and no new charge.",
        format: "uuid",
        type: "string",
      },
      retry_of_run_id: { ...opaqueId, type: ["string", "null"] },
      text: { maxLength: MAX_USER_TEXT_CHARS, minLength: 1, type: ["string", "null"] },
    },
    required: ["conversation_id", "request_id"],
    type: "object",
  },
};

export const assistantSchemas = {
  ...assistantConfigSchemas,
  ...conversationSchemas,
  ...requestSchemas,
};
