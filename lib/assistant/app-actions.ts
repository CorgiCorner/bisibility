import "server-only";
import { type AppTokenPrincipal, liveAppScopes } from "@/lib/api/app-principal";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { publishWorkerIntent } from "@/lib/worker-intents/realtime";
import { AssistantRequestError, assistantProject } from "./access";
import { requireAppAssistant } from "./app-config";
import { appDecisionSchema, appTurnSchema } from "./app-schemas";
import { assertAppScreen } from "./app-screen";
import { expireAssistantApprovals } from "./approval-expiry";
import { assistantConfig } from "./config";
import { getAssistantConversation } from "./conversations";
import { stopAssistantRun } from "./run-control";
import { decideAssistantTool } from "./tool-approval";
import { assistantTransaction } from "./transaction";
import { startAssistantTurn } from "./turn-start";
import { assistantRunView, assistantToolCallView } from "./views";
import { type ToolDecision, toolDecisionSchema } from "./wire";

/** A run as the app sees it: `lastSeq` is null for a run answered in the browser, without events. */
export async function appRunView(runId: string) {
  const run = await prisma.assistantRun.findUniqueOrThrow({
    include: {
      appRun: { select: { lastSeq: true } },
      attempts: { select: { status: true } },
    },
    where: { id: runId },
  });
  const charges =
    run.funding === "credits"
      ? await (await import("./funding-extension")).readAssistantRunCharges([run.id])
      : null;
  return {
    ...assistantRunView(run, run.attempts, charges?.get(run.id) ?? null),
    lastSeq: run.appRun?.lastSeq ?? null,
  };
}

/** Stores the question. The same request ID always returns the run it created the first time. */
export async function createAppTurn(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  value: unknown,
) {
  const body = appTurnSchema.parse(value);
  await requireAppAssistant(principal.userId);
  const project = await assistantProject(projectPublicId, principal.userId);
  if (body.context) await assertAppScreen(project, body.context);
  const config = body.model_id ? null : await assistantConfig(projectPublicId, principal.userId);
  const modelId = body.model_id ?? config?.defaults.modelId ?? config?.models[0]?.id;
  if (!modelId) throw new AssistantRequestError("model_unavailable", 503);
  const started = await startAssistantTurn(
    principal.userId,
    {
      conversationId: body.conversation_id,
      effort: body.effort ?? undefined,
      maxOutputTokens: body.max_output_tokens ?? undefined,
      modelId,
      project: projectPublicId,
      requestId: body.request_id,
      retryOfRunId: body.retry_of_run_id ?? undefined,
      text: body.text ?? undefined,
    },
    { principal, screen: body.context ?? null },
  );
  const runId = started.duplicate ? started.runId : started.run.id;
  if (!started.duplicate) await publishWorkerIntent("assistant_app_run");
  return {
    conversationId: started.duplicate ? started.conversationId : started.conversation.id,
    replayed: started.duplicate,
    run: await appRunView(runId),
  };
}

export async function readAppConversation(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  id: string,
) {
  const conversation = await getAssistantConversation(id, principal.userId);
  if (conversation.projectPublicId !== projectPublicId)
    throw new AssistantRequestError("permission_denied", 404);
  const stored = await prisma.assistantAppRun.findMany({
    select: { lastSeq: true, runId: true },
    where: { runId: { in: conversation.runs.map((run) => run.id) } },
  });
  const lastSeq = new Map(stored.map((row) => [row.runId, row.lastSeq]));
  return {
    ...conversation,
    runs: conversation.runs.map((run) => ({ ...run, lastSeq: lastSeq.get(run.id) ?? null })),
  };
}

async function projectRun(principal: AppTokenPrincipal, projectPublicId: string, runId: string) {
  const project = await assistantProject(projectPublicId, principal.userId);
  const run = await prisma.assistantRun.findFirst({
    select: { id: true },
    where: { id: runId, projectId: project.id, userId: principal.userId },
  });
  if (!run) throw new AssistantRequestError("permission_denied", 404);
}

export async function stopAppRun(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  runId: string,
) {
  await projectRun(principal, projectPublicId, runId);
  await stopAssistantRun(runId, principal.userId);
  return { run: await appRunView(runId) };
}

/** Statuses a decided call can have reached, for a repeated request after a lost response. */
const DECIDED: Record<ToolDecision["decision"], readonly string[]> = {
  approve: ["approved", "running", "completed", "failed", "blocked", "unknown"],
  deny: ["denied"],
};

/** Hands the run back to a worker, on behalf of the sign-in that decided. */
async function queueDecided(
  tx: Prisma.TransactionClient,
  principal: AppTokenPrincipal,
  runId: string,
) {
  const now = new Date();
  const identity = {
    authorizationCodeId: principal.authorizationCodeId,
    authTime: principal.authTime,
    clientId: principal.clientId,
    scopes: [...principal.scopes],
  };
  const queued = await tx.assistantAppRun.updateMany({
    data: {
      ...identity,
      phase: { increment: 1 },
      probeAt: now,
      requestedAt: now,
      state: "queued",
    },
    where: { runId, state: "waiting" },
  });
  // A worker still closing the previous part sees the decision itself and queues the next one.
  if (queued.count || (await tx.assistantAppRun.count({ where: { runId } }))) return;
  // Asked in the browser, decided in the app: from here on the worker owns the run.
  const run = await tx.assistantRun.findUniqueOrThrow({
    select: { conversationId: true },
    where: { id: runId },
  });
  const question = await tx.assistantMessage.findFirstOrThrow({
    orderBy: { seq: "desc" },
    select: { id: true },
    where: { conversationId: run.conversationId, role: "user" },
  });
  await tx.assistantAppRun.create({
    data: { ...identity, runId, userId: principal.userId, userMessageId: question.id },
  });
}

export async function decideAppTool(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  toolCallId: string,
  value: unknown,
) {
  const body = appDecisionSchema.parse(value);
  await requireAppAssistant(principal.userId);
  const decision = toolDecisionSchema.parse({
    argsHash: body.args_hash,
    decision: body.decision,
    maxCostCents: body.max_cost_cents,
    requestId: body.request_id,
  });
  const project = await assistantProject(projectPublicId, principal.userId);
  const where = { id: toolCallId, projectId: project.id, userId: principal.userId };
  const target = await prisma.assistantToolCall.findFirst({ where });
  if (!target) throw new AssistantRequestError("permission_denied", 404);
  const repeated =
    target.argsHash === decision.argsHash && DECIDED[decision.decision].includes(target.status);
  if (!repeated) {
    const scopes = await liveAppScopes(principal);
    if (!scopes) throw new AssistantRequestError("permission_denied", 401);
    await assistantTransaction((tx) => expireAssistantApprovals(tx, target.runId));
    await assistantTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM assistant_runs WHERE id = ${target.runId} FOR UPDATE`;
      await decideAssistantTool(tx, {
        decision,
        tokenScopes: scopes,
        toolCallId,
        userId: principal.userId,
      });
      await queueDecided(tx, principal, target.runId);
    });
    await publishWorkerIntent("assistant_app_run");
  }
  const call = await prisma.assistantToolCall.findUniqueOrThrow({ where: { id: toolCallId } });
  return { run: await appRunView(target.runId), toolCall: assistantToolCallView(call) };
}
