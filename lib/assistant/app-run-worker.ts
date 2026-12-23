import "server-only";
import { type AppTokenPrincipal, liveAppScopes } from "@/lib/api/app-principal";
import { type ApiScope, hasApiScope } from "@/lib/api/scope-policy";
import { prisma } from "@/lib/db/prisma";
import type { AssistantAppRun, AssistantRun } from "@/lib/generated/prisma/client";
import { AssistantRequestError } from "./access";
import { freeRunModel } from "./accounting-binding";
import { aiConsentGranted, appAssistantAvailable, freeRunLimits } from "./app-extension";
import { failAppRun } from "./app-run-close";
import { appRunEventWriter } from "./app-run-events";
import { appScreenSchema } from "./app-schemas";
import { APP_SCREEN_TOPICS, readAppScreen } from "./app-screen";
import { assistantRunLifetime } from "./run-control";
import { executeAssistantRun, type UnsequencedAssistantEvent } from "./run-engine";
import { assistantRunInput } from "./run-input";
import { executeApprovedAssistantTool } from "./tool-execution";
import { assistantTransaction } from "./transaction";
import { assistantRunView, assistantToolCallView } from "./views";
import { ASSISTANT_ERROR_CODES, type AssistantErrorCode } from "./wire";

const LEASE_MS = 60_000;
const RENEW_MS = 15_000;
/** Longer than the window in which a decided call may still start. */
const WAITING_PROBE_MS = 150_000;

export type AppRunClaim = { runId: string; phase: number };
type ClaimedRun = AssistantAppRun & { run: AssistantRun };
type Emit = (event: UnsequencedAssistantEvent) => void;

/** One worker gets each phase of a run. A second start of the same phase finds nothing to do. */
async function claimAppRun(claim: AppRunClaim): Promise<ClaimedRun | null> {
  const claimed = await prisma.assistantAppRun.updateMany({
    data: { leaseUntil: new Date(Date.now() + LEASE_MS), state: "running" },
    where: { ...claim, state: "queued" },
  });
  if (claimed.count !== 1) return null;
  return prisma.assistantAppRun.findUnique({
    include: { run: true },
    where: { runId: claim.runId },
  });
}

export function storedAppPrincipal(row: AssistantAppRun): AppTokenPrincipal {
  return {
    authorizationCodeId: row.authorizationCodeId,
    authTime: row.authTime,
    clientId: row.clientId,
    kind: "app_token",
    scopes: row.scopes as ApiScope[],
    userId: row.userId,
  };
}

/** Before every step: the rollout, the consent and the sign-in must all still stand. */
function stepGuard(principal: AppTokenPrincipal, run: AssistantRun) {
  return async () => {
    if (!(await appAssistantAvailable(principal.userId)))
      throw new AssistantRequestError("assistant_paused", 503);
    if (!(await aiConsentGranted(principal.userId, run.provider)))
      throw new AssistantRequestError("consent_required", 403);
    const scopes = await liveAppScopes(principal);
    if (!scopes) throw new AssistantRequestError("permission_denied", 401);
    return { readOnly: run.funding === "free" || !hasApiScope(scopes, "write") };
  };
}

/**
 * Executes the tools approved since the run paused. Returns false while the run still waits: for
 * another decision, or for an operation whose outcome is not known.
 */
async function runDecidedTools(run: AssistantRun, principal: AppTokenPrincipal, emit: Emit) {
  const approved = await prisma.assistantToolCall.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true },
    where: { runId: run.id, status: "approved" },
  });
  for (const { id } of approved) {
    try {
      await executeApprovedAssistantTool(id, principal);
    } catch {
      // Refused before it started; a call that did start is already stored as unknown.
      await prisma.assistantToolCall.updateMany({
        data: { status: "blocked" },
        where: { id, status: "approved" },
      });
    }
  }
  const calls = await prisma.assistantToolCall.findMany({
    orderBy: { createdAt: "asc" },
    where: { category: { notIn: ["read", "excluded"] }, runId: run.id },
  });
  const message = await prisma.assistantMessage.findFirstOrThrow({
    select: { id: true },
    where: { role: "assistant", runId: run.id },
  });
  for (const call of calls)
    emit({ call: assistantToolCallView(call), messageId: message.id, type: "tool.updated" });
  if (calls.some((call) => ["proposed", "approved", "running", "unknown"].includes(call.status)))
    return false;
  const resumed = await prisma.assistantRun.updateMany({
    data: { status: "running_tool" },
    where: { id: run.id, status: "awaiting_approval" },
  });
  return resumed.count === 1;
}

async function answer(row: ClaimedRun, emit: Emit, onLifetime: (abort: () => void) => void) {
  const principal = storedAppPrincipal(row);
  let { run } = row;
  if (run.status === "awaiting_approval") {
    if (!(await runDecidedTools(run, principal, emit))) {
      const current = await prisma.assistantRun.findUniqueOrThrow({ where: { id: run.id } });
      emit({ run: assistantRunView(current), type: "run.finished" });
      return;
    }
    run = { ...run, status: "running_tool" };
  }
  const input = await assistantRunInput(run, principal.userId, row.userMessageId);
  const free =
    run.funding === "free" ? await prisma.$transaction((tx) => freeRunLimits(tx, run.id)) : null;
  const guard = stepGuard(principal, run);
  const screen = appScreenSchema.safeParse(row.context);
  // Checked before the screen is read too: without consent nothing is even prepared for a model.
  await guard();
  const lifetime = assistantRunLifetime(run.id);
  onLifetime(lifetime.abort);
  try {
    await executeAssistantRun({
      ...input,
      emit,
      guard,
      maxSteps: free?.maxSteps,
      model: free ? freeRunModel(input.model, free) : input.model,
      principal,
      retry: input.userMessage.runId !== run.id,
      run,
      signal: lifetime.signal,
      timedOut: lifetime.timedOut,
      userMessage: input.userMessage.runId === run.id && row.phase === 1 ? input.userMessage : null,
      ...(screen.success
        ? {
            context: { path: APP_SCREEN_TOPICS[screen.data.type] },
            screen: await readAppScreen(principal, input.project.publicId, screen.data, run.id),
          }
        : {}),
    });
  } finally {
    lifetime.dispose();
  }
}

/** Returns the claim: the stream ends, waits for a decision, or continues with a new phase. */
async function releaseAppRun(claim: AppRunClaim, now = new Date()) {
  await assistantTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM assistant_runs WHERE id = ${claim.runId} FOR UPDATE`;
    const [mine] = await tx.$queryRaw<{ runId: string }[]>`
      SELECT "runId" FROM assistant_app_runs
      WHERE "runId" = ${claim.runId} AND phase = ${claim.phase} AND state = 'running' FOR UPDATE`;
    if (!mine) return;
    const run = await tx.assistantRun.findUniqueOrThrow({ where: { id: claim.runId } });
    if (run.status !== "awaiting_approval") {
      await tx.assistantAppRun.update({
        data: { finishedAt: now, leaseUntil: null, state: "done" },
        where: { runId: claim.runId },
      });
      if (run.funding === "free")
        await (await import("./app-extension")).settleFreeQuestion(tx, run.id, now);
      return;
    }
    // A decision may have arrived while this worker was still closing the previous part.
    const calls = await tx.assistantToolCall.findMany({
      select: { status: true },
      where: { runId: run.id, status: { in: ["proposed", "approved", "running", "unknown"] } },
    });
    const decided = !calls.length || calls.some((call) => call.status === "approved");
    await tx.assistantAppRun.update({
      data: decided
        ? { leaseUntil: null, phase: { increment: 1 }, probeAt: now, state: "queued" }
        : {
            leaseUntil: null,
            probeAt: new Date(now.getTime() + WAITING_PROBE_MS),
            state: "waiting",
          },
      where: { runId: claim.runId },
    });
  });
}

function errorCode(error: unknown): AssistantErrorCode {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  return ASSISTANT_ERROR_CODES.find((known) => known === code) ?? "internal";
}

/** Answers one queued phase. Safe to start more than once: only the first start does anything. */
export async function executeAppRun(claim: AppRunClaim) {
  const row = await claimAppRun(claim);
  if (!row) return { claimed: false };
  let abort: () => void = () => undefined;
  const writer = appRunEventWriter(claim, () => abort());
  const renew = setInterval(() => {
    void prisma.assistantAppRun
      .updateMany({
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
        where: { ...claim, state: "running" },
      })
      .then((kept) => {
        if (kept.count !== 1) abort();
      })
      .catch(() => undefined);
  }, RENEW_MS);
  try {
    await answer(row, writer.emit, (stop) => {
      abort = stop;
    });
    await writer.flush();
    await releaseAppRun(claim);
  } catch (error) {
    // Refused before the engine started, or our own storage failed: the run must not stay open.
    await writer.flush();
    await assistantTransaction(async (tx) => {
      const mine = await tx.assistantAppRun.updateMany({
        data: { leaseUntil: null },
        where: { ...claim, state: "running" },
      });
      if (mine.count) await failAppRun(tx, { ...claim, state: "running" }, errorCode(error));
    });
  } finally {
    clearInterval(renew);
  }
  return { claimed: true };
}
