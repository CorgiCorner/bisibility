import { AssistantRequestError } from "@/lib/assistant/access";
import { assistantRunView, assistantToolCallView } from "@/lib/assistant/views";
import type { AssistantRun, AssistantToolCall } from "@/lib/generated/prisma/client";
import { beforeEach, expect, it, vi } from "vitest";
import { handleApiRequest } from "./router";

const projectId = "prj_a00000000000000000000000";
const base = `projects/${projectId}/assistant`;
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  config: vi.fn(),
  conversation: vi.fn(),
  create: vi.fn(),
  decide: vi.fn(),
  funding: vi.fn(),
  list: vi.fn(),
  scope: vi.fn(),
  stop: vi.fn(),
  stream: vi.fn(),
}));

vi.mock("./router", async (original) =>
  (await import("./response-capture.test-support")).captureRouter(await original()),
);
vi.mock("./auth", async (original) => ({
  ...(await original<typeof import("./auth")>()),
  authenticateBearer: mocks.auth,
}));
vi.mock("./personal-scope", async (original) => ({
  ...(await original<typeof import("./personal-scope")>()),
  resolvePersonalProjectScope: mocks.scope,
}));
vi.mock("./ratelimit", () => ({
  checkRateLimit: async () => ({ headers: new Headers(), success: true }),
}));
vi.mock("@/lib/assistant/app-actions", () => ({
  createAppTurn: mocks.create,
  decideAppTool: mocks.decide,
  readAppConversation: mocks.conversation,
  stopAppRun: mocks.stop,
}));
vi.mock("@/lib/assistant/app-config", () => ({
  appAssistantConfig: mocks.config,
  requireAppAssistant: vi.fn(),
}));
vi.mock("@/lib/assistant/app-run-stream", () => ({ appRunEventStream: mocks.stream }));
vi.mock("@/lib/assistant/conversations", () => ({ listAssistantConversations: mocks.list }));
vi.mock("@/lib/assistant/first-question", () => ({ trackFirstAppQuestion: vi.fn() }));
vi.mock("@/lib/assistant/funding-preference", () => ({
  saveAssistantFundingPreference: mocks.funding,
}));

const now = new Date("2026-12-22T05:00:00.000Z");
const run = assistantRunView(
  {
    conversationId: "conversation-1",
    costCertainty: "measured",
    costMicroUsd: { toString: () => "1234" },
    createdAt: now,
    errorCode: null,
    finishedAt: now,
    funding: "credits",
    id: "run-1",
    inputTokens: 1_000,
    modelId: "model",
    outputTokens: 100,
    provider: "openai",
    status: "completed",
  } as unknown as AssistantRun,
  [],
  "1.2500",
);
const appRun = { ...run, lastSeq: 7 };
const call = assistantToolCallView({
  args: { keywords: ["example"] },
  argsHash: "a".repeat(64),
  category: "mutation",
  createdAt: now,
  estimatedCostCents: null,
  expiresAt: now,
  id: "call-1",
  maxCostCents: null,
  result: null,
  runId: "run-1",
  status: "proposed",
  toolName: "add_keywords",
} as unknown as AssistantToolCall);

function signIn(options: { app?: boolean; assistant?: boolean; scopes?: string[] } = {}) {
  const scopes = options.scopes ?? ["read", "write"];
  const user = { deactivatedAt: null, email: "app@example.com", id: "user-1", name: "App" };
  mocks.auth.mockResolvedValue({
    kind: "personal_token",
    memberships: [],
    token: { id: "token-1", scopes, userId: user.id },
    user,
    ...(options.app === false
      ? {}
      : {
          appGrant: {
            assistant: options.assistant ?? true,
            authorizationCodeId: null,
            authTime: now,
          },
          authTime: now,
          oauthClientId: "bisibility-ios",
        }),
  });
  mocks.scope.mockResolvedValue({
    auth: {
      apiKey: { id: "token-1", name: "App", prefix: "", projectId: "project-1", scopes },
      kind: "project_key",
      project: { domain: "example.com", id: "project-1", publicId: projectId, writeMode: "active" },
    },
    role: "owner",
  });
}

async function send(method: string, path: string, body?: unknown, handle = handleApiRequest) {
  const response = await handle(
    new Request(`https://example.com/api/v1/${base}/${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { authorization: "Bearer fixture", "content-type": "application/json" },
      method,
    }),
    `${base}/${path}`.split("?")[0].split("/"),
  );
  return { body: await response.json(), status: response.status };
}
const turn = {
  conversation_id: null,
  request_id: "00000000-0000-4000-8000-000000000000",
  text: "Which keywords dropped?",
};

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("returns the configuration with free questions and money as cents", async () => {
  mocks.config.mockResolvedValue({
    consent: { granted: false, required: true },
    creditsEnabled: true,
    defaults: { funding: { mode: "credits", provider: "openai" }, modelId: "model" },
    enabled: true,
    free: { remaining: 4, resetsAt: null, total: 5, used: 1 },
    funding: [
      {
        available: true,
        credential: { id: "key-1", last4: "1234", status: "active" },
        mode: "credits",
        provider: "openai",
        reason: null,
        usage: { heldCents: "0.5000", limitCents: null, usedCents: "12.2500" },
      },
    ],
    fundingPreference: [{ mode: "credits", provider: "openai" }],
    limits: { maxSteps: 6, maxUserTextChars: 8_000 },
    models: [
      {
        defaultEffort: "low",
        efforts: ["low", "medium"],
        id: "model",
        label: "Model",
        maxOutputTokens: 4_096,
        provider: "openai",
        toolUse: true,
      },
    ],
    project: { name: "Example", publicId: projectId, readOnly: false, role: "owner" },
    reason: null,
    starters: [{ id: "drops", label: "Drops", prompt: "Which keywords dropped?" }],
  });
  const { body, status } = await send("GET", "config");
  expect(status).toBe(200);
  expect(body.data.funding[0].usage).toEqual({
    held_cents: 0.5,
    limit_cents: null,
    used_cents: 12.25,
  });
});

it("stores a question, stops it and reads the conversation back", async () => {
  mocks.create.mockResolvedValue({
    conversationId: "conversation-1",
    replayed: false,
    run: appRun,
  });
  const created = await send("POST", "turns", turn);
  expect(created.status).toBe(202);
  expect(created.body.data.run.usage).toMatchObject({ charged_cents: 1.25, cost_cents: 0.1234 });
  expect(mocks.create).toHaveBeenCalledWith(
    expect.objectContaining({ clientId: "bisibility-ios", kind: "app_token", userId: "user-1" }),
    projectId,
    turn,
  );
  mocks.stop.mockResolvedValue({ run: appRun });
  expect((await send("POST", "runs/run-1/stop")).status).toBe(200);
  mocks.conversation.mockResolvedValue({
    activeRunId: null,
    id: "conversation-1",
    messages: [
      {
        createdAt: now.toISOString(),
        id: "message-1",
        parts: [
          { text: "Two keywords dropped.", type: "text" },
          { call, type: "tool" },
        ],
        partial: false,
        role: "assistant",
        runId: "run-1",
        seq: 1,
      },
    ],
    projectPublicId: projectId,
    runs: [appRun],
    title: "Drops",
  });
  expect((await send("GET", "conversations/conversation-1")).body.data.runs[0].last_seq).toBe(7);
  mocks.list.mockResolvedValue([
    {
      id: "conversation-1",
      pendingApprovals: 1,
      status: "completed",
      title: "Drops",
      updatedAt: now.toISOString(),
    },
  ]);
  expect((await send("GET", "conversations")).body.data).toHaveLength(1);
});

it("records a decision and a funding choice", async () => {
  mocks.decide.mockResolvedValue({ run: appRun, toolCall: call });
  const decision = {
    args_hash: "a".repeat(64),
    decision: "approve",
    max_cost_cents: null,
    request_id: turn.request_id,
  };
  expect((await send("POST", "tool-calls/call-1/decision", decision)).status).toBe(202);
  mocks.funding.mockResolvedValue({ mode: "byok", provider: "openai" });
  expect((await send("PUT", "funding", { mode: "byok", provider: "openai" })).status).toBe(200);
  signIn({ scopes: ["read"] });
  expect((await send("PUT", "funding", { mode: "byok", provider: "openai" })).status).toBe(403);
  expect(mocks.funding).toHaveBeenCalledTimes(1);
});

it("refuses other tokens and names the reason of a refusal", async () => {
  signIn({ app: false });
  expect((await send("POST", "turns", turn)).status).toBe(403);
  signIn({ assistant: false });
  expect((await send("GET", "config")).status).toBe(403);
  expect(mocks.create).not.toHaveBeenCalled();
  signIn();
  mocks.create.mockRejectedValue(new AssistantRequestError("consent_required", 403));
  const refused = await send("POST", "turns", turn);
  expect([refused.status, refused.body.details.assistant_code]).toEqual([403, "consent_required"]);
});

it("streams events after the last number the app has, and hides an internal error", async () => {
  mocks.stream.mockResolvedValue(
    new Response("{}\n", { headers: { "content-type": "application/x-ndjson" } }),
  );
  expect((await send("GET", "runs/run-1/events?after=7")).status).toBe(200);
  expect(mocks.stream).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "user-1" }),
    projectId,
    "run-1",
    7,
    expect.anything(),
  );
  expect((await send("GET", "runs/run-1/events?after=-1")).status).toBe(400);
  mocks.create.mockRejectedValue(new Error("private detail"));
  // An internal error is not a documented answer, so it stays out of the recorded responses.
  const { handleApiRequest: unrecorded } =
    await vi.importActual<typeof import("./router")>("./router");
  const failed = await send("POST", "turns", turn, unrecorded);
  expect(failed.status).toBe(500);
  expect(JSON.stringify(failed.body)).not.toContain("private detail");
});
