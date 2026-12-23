import {
  type AssistantOperationId,
  assistantOpaqueIdParameters,
  assistantPolicies,
} from "./assistant-registry";
import { problemResponse, problemResponses } from "./openapi-problem";
import { sdkName } from "./openapi-sdk-schema";

export { assistantSchemas } from "./openapi-assistant-schemas";

type Definition = {
  description: string;
  input?: string;
  list?: boolean;
  output: string;
  status?: "202";
  summary: string;
};

const definitions: Record<AssistantOperationId, Definition> = {
  createAssistantTurn: {
    description:
      "Stores a question and returns its run at once; a worker answers it, so closing the app does not stop it. The highest cost is reserved before any model call. request_id replaces Idempotency-Key: repeating it returns the same run with replayed true, also while the answer is still being written. details.assistant_code names a refusal, for example consent_required, free_questions_used or conversation_busy.",
    input: "AssistantTurnRequest",
    output: "AssistantTurn",
    status: "202",
    summary: "Ask the assistant",
  },
  decideAssistantToolCall: {
    description:
      "Approves or denies one proposed action. Copy args_hash and max_cost_cents from the tool call shown to the person: a changed argument or cost is refused with approval_conflict, a late decision with approval_expired. The same run then continues with higher event numbers.",
    input: "AssistantToolDecisionRequest",
    output: "AssistantToolDecision",
    status: "202",
    summary: "Decide on a proposed action",
  },
  getAssistantConfig: {
    description:
      "Models, funding, limits, starter questions, consent and free questions for this person in this project. Funding mode free appears only for an account on the Free plan.",
    output: "AssistantConfig",
    summary: "Get the assistant configuration",
  },
  getAssistantConversation: {
    description:
      "One conversation of this person with its messages and the state of each run. While active_run_id is set, read that run's events from the start to follow the answer.",
    output: "AssistantConversation",
    summary: "Get a conversation",
  },
  listAssistantConversations: {
    description: "The 50 most recent conversations of this person in this project.",
    list: true,
    output: "AssistantConversationSummary",
    summary: "List conversations",
  },
  setAssistantFunding: {
    description:
      "Stores who pays for answers in this project: Credits or the project's own provider key. Only people who manage provider connections may change it. Keys are added on the web.",
    input: "AssistantFundingRequest",
    output: "AssistantFundingChoice",
    summary: "Choose assistant funding",
  },
  stopAssistantRun: {
    description:
      "Stops a run. A worker that is writing the answer ends it within seconds. Repeating the call is safe.",
    output: "AssistantRunStopped",
    summary: "Stop an answer",
  },
  streamAssistantRunEvents: {
    description:
      "Newline-delimited JSON, one AssistantRunEvent per line, from stored events with seq greater than after. The server closes the response after about 55 seconds: connect again with the last seq, and nothing is lost or repeated. A heartbeat repeats the last seq about every 10 seconds of silence. The stream ends after run.finished; status awaiting_approval there means that a decision is needed.",
    output: "AssistantRunEvent",
    summary: "Read the events of a run",
  },
};

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ "application/json": { schema } });
const appSecurity = (scope: string) => [
  { AppOAuth: [scope === "write" ? "api:write" : "api:read", "api:assistant"] },
];

function success(id: AssistantOperationId, { list, output, status }: Definition) {
  if (id === "streamAssistantRunEvents")
    return {
      content: { "application/x-ndjson": { schema: ref(output) } },
      description: "Events of the run",
    };
  const data = list ? { items: ref(output), type: "array" } : ref(output);
  return {
    content: json({
      additionalProperties: false,
      properties: { data },
      required: ["data"],
      type: "object",
      ...sdkName(`${output}${list ? "List" : ""}Response`),
    }),
    description: status === "202" ? "Accepted; a worker continues" : "Assistant data",
  };
}

function parameters(id: AssistantOperationId) {
  const opaque = assistantOpaqueIdParameters[id];
  return [
    ...(opaque
      ? [
          {
            in: "path",
            name: opaque,
            required: true,
            schema: {
              description: "Opaque ID issued by the server, resolved only for this person.",
              maxLength: 64,
              minLength: 1,
              type: "string",
            },
          },
        ]
      : []),
    ...(id === "streamAssistantRunEvents"
      ? [
          {
            in: "query",
            name: "after",
            required: false,
            schema: {
              default: 0,
              description: "The last seq already received.",
              maximum: 2_147_483_647,
              minimum: 0,
              type: "integer",
            },
          },
        ]
      : []),
  ];
}

export function assistantPaths() {
  const paths: Record<string, Record<string, object>> = {};
  for (const [key, policy] of Object.entries(assistantPolicies)) {
    const id = key as AssistantOperationId;
    const definition = definitions[id];
    paths[policy.path] ??= {};
    paths[policy.path][policy.method.toLowerCase()] = {
      description: `${definition.description} First-party app tokens with the api:assistant scope only.`,
      operationId: id,
      parameters: parameters(id),
      ...(definition.input
        ? { requestBody: { content: json(ref(definition.input)), required: true } }
        : {}),
      responses: {
        [definition.status ?? "200"]: success(id, definition),
        ...problemResponses,
        ...(policy.method === "GET"
          ? {}
          : { "409": problemResponse("Conflict; details.assistant_code names the reason") }),
        "503": problemResponse("The assistant is off or paused; see details.assistant_code"),
      },
      security: appSecurity(policy.requiredScope),
      summary: definition.summary,
    };
  }
  return paths;
}
