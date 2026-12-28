import { checkActualCostAttempt } from "@/lib/ai-research/actual-cost-ledger";
import { requireResolvedGenerations } from "@/lib/ai-tracking/stores/generation-validation";
import { makePublicId } from "@/lib/db/public-id";
import { makePublicId as makeResourceId } from "@/lib/db/public-id-resources";
import type { Prisma, PrismaClient } from "@/lib/generated/prisma/client";
import { assertConnectionRecoveryAdmission } from "@/lib/integrations/provider-recovery/admission";
import { readConnectionRecovery } from "@/lib/integrations/provider-recovery/read";
import { guardConnectionFundingMutation } from "@/lib/metering/budget-mirror";
import { ensureProjectSpendingBudget } from "@/lib/metering/project-budget-bootstrap";
import { reconcileProviderUsage } from "@/lib/provider-usage/reconcile";
import { createProviderRequestJournal } from "@/lib/provider-usage/request-journal";
import { buildProviderTag } from "@/lib/provider-usage/tag";
import { closedUnknownOperations } from "@/lib/provider-usage/uncertainty-closeout-state";
import { requestEnvelope } from "@/lib/providers/serp/dataforseo-client";
import { dataForSeoRankRequest } from "@/lib/providers/serp/dataforseo-rank-request";
import type { SerpRankInput } from "@/lib/providers/types";
import { markStaleRunningChecks } from "@/lib/rank-check/stale-checks";
import type { MeterReserveInput } from "@usagekit/core";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { listUnknownCloseoutCandidates } from "./list";
import { unknownCloseoutManifest, unknownCloseoutPolicy } from "./manifest";
import { unknownFixture } from "./postgres.test-fixture";
import { applyUnknownCloseout, previewUnknownCloseout } from "./service";
import { unknownCloseoutSnapshot } from "./snapshot";

const shared = vi.hoisted(() => ({ db: null as unknown as PrismaClient }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    return shared.db;
  },
}));

vi.mock("@/lib/ops/notify", () => ({ notifyOps: vi.fn() }));

const HOUR = 3_600_000;
let f: Awaited<ReturnType<typeof unknownFixture>>;

beforeAll(async () => {
  vi.stubEnv("BISIBILITY_SECRETS_KEY", Buffer.alloc(32, 7).toString("base64"));
  // The self-hosted default: no automatic provider history lookup runs.
  vi.stubEnv("PROVIDER_RECOVERY", "off");
  f = await unknownFixture();
  shared.db = f.db;
  vi.stubEnv("METERING_NAMESPACE", f.namespace);
  await f.db.$transaction((tx) => ensureProjectSpendingBudget(tx, f.namespace, "liveowner"));
}, 120_000);
afterEach(async () => {
  vi.unstubAllGlobals();
});
afterAll(async () => {
  if (f) await f.close();
  vi.unstubAllEnvs();
});

/** Same journal, attribution and native request as the live runner; only the HTTP call differs. */
async function liveAttempt() {
  const check = await f.db.rankCheck.create({
    data: {
      publicId: makePublicId("check"),
      keywordId: f.keyword.id,
      provider: "dataforseo",
      status: "running",
      trigger: "scheduled",
    },
  });
  const context = {
    projectId: "liveowner",
    correlationId: check.id,
    source: "worker",
    trigger: "scheduled",
    feature: "rank_check",
  } as const;
  const tag = buildProviderTag({
    context,
    credentialSource: "own",
    instanceSlug: "fixture",
    stage: "dev",
  });
  const journal = createProviderRequestJournal(f.db, {
    attribution: { context, tag },
    connectionId: f.connection,
    projectId: "liveowner",
    keywordId: f.keyword.id,
    provider: "dataforseo",
    unit: "cents",
    credentialVersion: f.version,
    estimate: { cents: "2.0000", units: "1" },
  });
  const location = await f.db.location.findUniqueOrThrow({
    where: { id: f.keyword.locationId ?? "" },
  });
  const request = dataForSeoRankRequest({
    keyword: f.keyword.text,
    device: "desktop",
    domain: "example.com",
    depth: 100,
    location,
    attribution: { context, tag },
  } as unknown as SerpRankInput);
  return { check, journal, request };
}

/** The worker dies after the transport fence: no code runs that could record a receipt. */
async function crashedAttempt() {
  const attempt = await liveAttempt();
  const prepared = await attempt.journal.observer.prepare?.({
    attemptKey: crypto.randomUUID(),
    request: attempt.request,
  });
  if (!prepared) throw new Error("The own-key journal must prepare a priced request");
  await attempt.journal.observer.beforeDispatch?.(prepared.attemptId);
  return { ...attempt, operationId: prepared.attemptId };
}

const later = () => new Date(Date.now() + 2 * HOUR);
/** The maintenance sweep ends the abandoned check; its default window is well under two hours. */
const endAbandonedChecks = (now: Date) => markStaleRunningChecks({ now });

async function row(operationId: string) {
  const [value] = await f.db.$queryRaw<
    {
      state: string;
      version: number;
      operation: string;
      funding: string;
      correlation: string;
      receipts: bigint;
      certainty: string | null;
      fenced: boolean;
      lease: Date | null;
      rankCheckId: string;
      queued: bigint;
      executionMode: string | null;
    }[]
  >`SELECT o.state,o.version,o.input->>'operation' AS operation,o.input->>'fundingSource' AS funding,
      o.input->>'correlationId' AS correlation,o.lease_expires_at AS lease,
      (SELECT count(*) FROM metering_receipt r WHERE r.operation_pk=o.operation_pk) AS receipts,
      (SELECT r.cost_certainty FROM metering_receipt r WHERE r.operation_pk=o.operation_pk ORDER BY sequence DESC LIMIT 1) AS certainty,
      p.fenced_at IS NOT NULL AS fenced,p.context->>'rankCheckId' AS "rankCheckId",
      (SELECT count(*) FROM queued_rank_check_tasks t WHERE t."rankCheckId"=p.context->>'rankCheckId') AS queued,
      i."executionMode"
    FROM metering_operation o JOIN metering_paid_attempt_context p
      ON p.namespace=o.namespace AND p.operation_id=o.operation_id
    LEFT JOIN provider_dispatch_identities i ON i."operationPk"=o.operation_pk
    WHERE o.namespace=${f.namespace} AND o.operation_id=${operationId}`;
  if (!value) throw new Error("Missing live operation");
  return value;
}

const manifest = (operations: { id: string; version: number }[], now: Date) => ({
  policy: unknownCloseoutPolicy,
  namespace: f.namespace,
  operator: f.operator,
  reason: "Owner accepts unknown original cost after evidence investigation",
  evidenceRef: "operator:fixture-live-review",
  recordedAt: now.toISOString(),
  operations: operations
    .map((operation) => ({ operationId: operation.id, expectedVersion: operation.version }))
    .sort((a, b) => (a.operationId < b.operationId ? -1 : 1)),
});
const preview = (value: unknown, now: Date) =>
  f.db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return previewUnknownCloseout(tx, value, now);
    },
    { isolationLevel: "RepeatableRead", timeout: 30000 },
  );

const close = async (operationId: string, now: Date) => {
  const value = manifest([{ id: operationId, version: (await row(operationId)).version }], now);
  const plan = await preview(value, now);
  await f.db.$transaction((tx) => applyUnknownCloseout(tx, value, plan.planHash, now), {
    isolationLevel: "ReadCommitted",
    timeout: 30000,
  });
  // Closure never claims a healthy account; the separate free check clears that pause.
  await f.db.providerConnectionRecovery.update({
    where: { connectionId: f.connection },
    data: { accountState: "verified", probeId: "fixture-positive-free-check" },
  });
  return plan;
};
const connectionState = (now: Date) => readConnectionRecovery("liveowner", f.connection, now);
const admission = (tx: Prisma.TransactionClient, now: Date) =>
  assertConnectionRecoveryAdmission(
    tx,
    {
      operationId: "next-check",
      operation: "serp.google.organic.live.advanced",
      scope: { namespace: f.namespace, group: "liveowner", connection: f.connection },
    } as MeterReserveInput,
    f.version,
    now,
    "rank_check",
  );

const listed = async (now: Date) =>
  (await listUnknownCloseoutCandidates(f.db, f, now)).operations.map(
    ({ operationId, expectedVersion, operation }) => ({ operationId, expectedVersion, operation }),
  );

class Rollback extends Error {}
/** Writes the disposition row exactly like the service, checks its effect, then discards it. */
async function withRecordedDisposition(
  operationId: string,
  check: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  await f.db
    .$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO metering_unknown_closeout
        (operation_pk,namespace,operation_id,version,input,attempt_id,credential_version,policy,plan_hash,actor_id,recorded_at)
        SELECT o.operation_pk,o.namespace,o.operation_id,o.version,o.input,p.dispatch_lease_id,
          p.context->>'providerCredentialVersion',${unknownCloseoutPolicy},${"a".repeat(64)},'closeout-owner',now()
        FROM metering_operation o JOIN metering_paid_attempt_context p
          ON p.namespace=o.namespace AND p.operation_id=o.operation_id
        WHERE o.namespace=${f.namespace} AND o.operation_id=${operationId}`;
      await check(tx);
      throw new Rollback();
    })
    .catch((error) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

/** The only open request on the connection while the first two cases run. */
let first: Awaited<ReturnType<typeof crashedAttempt>>;

it("a crashed live check pauses the connection, and only a closeout disposition is missing", async () => {
  first = await crashedAttempt();
  const attempt = first;
  const now = later();
  await endAbandonedChecks(now);
  expect(await row(attempt.operationId)).toMatchObject({
    state: "dispatch_intended",
    operation: "serp.google.organic.live.advanced",
    funding: "byok",
    correlation: attempt.check.id,
    rankCheckId: attempt.check.id,
    executionMode: "live",
    fenced: true,
    receipts: 0n,
    queued: 0n,
  });
  expect(await f.db.rankCheck.findUnique({ where: { id: attempt.check.id } })).toMatchObject({
    status: "failed",
    error: "Check timed out.",
  });
  // The regular reconciler has no evidence for a live request and never ends it.
  expect(await reconcileProviderUsage(f.db)).toMatchObject({ reconciled: 0, failed: 0 });
  expect((await row(attempt.operationId)).state).toBe("dispatch_intended");
  expect(await listed(now)).toEqual([
    {
      operationId: attempt.operationId,
      expectedVersion: (await row(attempt.operationId)).version,
      operation: "serp.google.organic.live.advanced",
    },
  ]);
  expect(await connectionState(now)).toMatchObject({
    paused: true,
    reason: "accounting_review",
    unconfirmedRequests: 1,
  });
  await expect(f.db.$transaction((tx) => admission(tx, now))).rejects.toMatchObject({
    reason: "accounting_review",
  });
  // The table accepts a live operation and the pause honours it without any queued task.
  await withRecordedDisposition(attempt.operationId, async (tx) => {
    await expect(admission(tx, now)).resolves.toBeUndefined();
    expect((await listUnknownCloseoutCandidates(tx, f, now)).operations).toEqual([]);
  });
});

it("a closed request no longer refuses key removal", async () => {
  await expect(
    f.db.$transaction((tx) => guardConnectionFundingMutation(tx, f.connection)),
  ).rejects.toThrow(/unresolved paid operations/);
  await withRecordedDisposition(first.operationId, async (tx) => {
    await expect(guardConnectionFundingMutation(tx, f.connection)).resolves.toBeUndefined();
  });
});

it("closes a terminal live check without a queued task and lifts the pause", async () => {
  const attempt = await crashedAttempt();
  const now = later();
  await endAbandonedChecks(now);
  const before = await row(attempt.operationId);
  const unconfirmed = (await connectionState(now))?.unconfirmedRequests ?? 0;
  expect(await close(attempt.operationId, now)).toMatchObject({
    count: 1,
    cost: "unknown",
    providerCalls: 0,
    paidReplay: false,
  });
  expect(await row(attempt.operationId)).toEqual(before);
  expect((await connectionState(now))?.unconfirmedRequests).toBe(unconfirmed - 1);
});

it("closes a live check whose timeout was recorded as an unknown-cost receipt", async () => {
  const attempt = await liveAttempt();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
  await expect(
    requestEnvelope(
      attempt.request.url,
      { ...attempt.request, headers: { "content-type": "application/json" } } as RequestInit,
      { login: "disposable", password: "disposable", usageObserver: attempt.journal.observer },
    ),
  ).rejects.toMatchObject({ name: "ProviderUsagePersistenceError", phase: "request" });
  const now = later();
  await endAbandonedChecks(now);
  const [operationId] = attempt.journal.attemptIds;
  expect(await row(operationId)).toMatchObject({
    state: "pending",
    receipts: 1n,
    certainty: "unknown",
    lease: null,
  });
  const unconfirmed = (await connectionState(now))?.unconfirmedRequests ?? 0;
  expect(unconfirmed).toBeGreaterThan(0);
  await close(operationId, now);
  expect((await connectionState(now))?.unconfirmedRequests).toBe(unconfirmed - 1);
});

/** An interrupted lookup: fenced, never answered, and owned by no rank check. */
async function crashedLookup(
  correlationId: string = crypto.randomUUID(),
  feature: "backlinks" | "ai_tracking" | "prompt_explorer" = "backlinks",
) {
  const context = {
    projectId: "liveowner",
    correlationId,
    source: "app",
    trigger: "manual",
    feature,
  } as const;
  const { observer } = createProviderRequestJournal(f.db, {
    attribution: { context, tag: `fixture-${correlationId}` },
    connectionId: f.connection,
    projectId: "liveowner",
    provider: "dataforseo",
    unit: "cents",
    credentialVersion: f.version,
    estimate: { cents: "3.0000", units: "1" },
  });
  const prepared = await observer.prepare?.({
    attemptKey: crypto.randomUUID(),
    request: {
      method: "POST",
      url: "https://api.dataforseo.com/v3/backlinks/summary/live",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([{ target: "example.com" }]),
    },
  });
  if (!prepared) throw new Error("The own-key journal must prepare a priced request");
  await observer.beforeDispatch?.(prepared.attemptId);
  return { operationId: prepared.attemptId, observer };
}

it("closes an interrupted backlinks request on the same key", async () => {
  const { operationId } = await crashedLookup();
  const now = later();
  expect(await row(operationId)).toMatchObject({
    operation: "backlinks.summary.live",
    state: "dispatch_intended",
    fenced: true,
    receipts: 0n,
    rankCheckId: null,
  });
  const unconfirmed = (await connectionState(now))?.unconfirmedRequests ?? 0;
  expect(unconfirmed).toBeGreaterThan(0);
  await close(operationId, now);
  expect((await connectionState(now))?.unconfirmedRequests).toBe(unconfirmed - 1);
});

it("a closed request stops blocking new prompt suggestions and prompt research", async () => {
  const now = later();
  const suggestions = () =>
    f.db.$transaction((tx) => requireResolvedGenerations(tx, "liveowner")).then(() => "allowed");
  const research = () =>
    checkActualCostAttempt({
      context: { projectId: "liveowner" } as Parameters<
        typeof checkActualCostAttempt
      >[0]["context"],
      connectionId: f.connection,
      id: crypto.randomUUID(),
      binding: "new-request",
    }).then(() => "allowed");
  const blocked = { reason: "usage_reconciliation_required" };

  const generation = crypto.randomUUID();
  const tracking = await crashedLookup(generation, "ai_tracking");
  await f.db.$transaction(async (tx) => {
    // Only the interrupted generation matters here, not the actor and preview behind it.
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    await tx.$executeRaw`INSERT INTO ai_tracking_suggestion_generations
      (id,"publicId","projectId","actorId","entrySource","idempotencyKey","requestHash",preview,"credentialConnectionId","requestedModel","attemptId",state,"updatedAt")
      VALUES('interrupted','asg_'||repeat('b',24),'liveowner','actor','app','interrupted',repeat('b',64),'{}',${f.connection},'model',${generation},
        'submission_started',now())`;
  });
  await expect(suggestions()).rejects.toMatchObject(blocked);
  await close(tracking.operationId, now);
  expect(await suggestions()).toBe("allowed");

  const correlation = crypto.randomUUID();
  const explorer = await crashedLookup(correlation, "prompt_explorer");
  const report = await f.db.agentReport.create({
    data: {
      publicId: makeResourceId("agr"),
      projectId: "liveowner",
      kind: "prompt_explorer",
      title: "Interrupted research",
      body: {},
      provenance: {
        actualCostState: "unknown",
        connectionId: f.connection,
        usageTags: [`fixture-${correlation}`],
      },
    },
  });
  await expect(research()).rejects.toMatchObject(blocked);
  await close(explorer.operationId, now);
  expect(await research()).toBe("allowed");

  const provenance = report.provenance as Prisma.JsonObject;
  const running = { ...provenance, actualCostState: "pending" };
  const save = (value: Prisma.InputJsonObject) =>
    f.db.agentReport.update({ where: { id: report.id }, data: { provenance: value } });
  // A report that is still running, or has no deadline to prove it is not, keeps blocking.
  for (const deadline of [{}, { executionDeadlineAt: Date.now() + HOUR }]) {
    await save({ ...running, ...deadline } as Prisma.InputJsonObject);
    await expect(research()).rejects.toMatchObject(blocked);
  }
  await save({ ...running, executionDeadlineAt: Date.now() - HOUR } as Prisma.InputJsonObject);
  expect(await research()).toBe("allowed");
  // One more request that nobody closed blocks again.
  const other = crypto.randomUUID();
  await crashedLookup(other, "prompt_explorer");
  await save({
    ...provenance,
    usageTags: [`fixture-${correlation}`, `fixture-${other}`],
  } as Prisma.InputJsonObject);
  await expect(research()).rejects.toMatchObject(blocked);
});

it("replays the same plan and reopens the request only when a cost arrives", async () => {
  const { operationId, observer } = await crashedLookup();
  const now = later();
  const value = manifest([{ id: operationId, version: (await row(operationId)).version }], now);
  const plan = await close(operationId, now);
  const unconfirmed = (await connectionState(now))?.unconfirmedRequests ?? 0;
  expect(await preview(value, now)).toMatchObject({ planHash: plan.planHash, replayed: true });
  const answer = { quantity: 1, cached: false, failed: false };
  await observer.settle(operationId, { ...answer, costCents: null });
  expect(await row(operationId)).toMatchObject({ state: "pending", certainty: "unknown" });
  // Nothing new is known, and the immutable journal could not record a second closure.
  expect((await connectionState(now))?.unconfirmedRequests).toBe(unconfirmed);
  const { operation_pk: pk } = await f.db.$queryRaw<
    { operation_pk: string }[]
  >`SELECT operation_pk FROM metering_operation WHERE operation_id=${operationId}`.then(
    ([value]) => value,
  );
  expect(await closedUnknownOperations(f.db, [pk])).toEqual(new Set([pk]));
  await observer.settle(operationId, { ...answer, costCents: 3 });
  expect((await row(operationId)).certainty).toBe("measured");
  expect(await closedUnknownOperations(f.db, [pk])).toEqual(new Set());
});

it("refuses a request whose cost the provider reported", async () => {
  const { operationId, observer } = await crashedLookup();
  await observer.settle(operationId, { costCents: 3, quantity: 1, cached: false, failed: false });
  const { version, certainty } = await row(operationId);
  expect(certainty).toBe("measured");
  const now = later();
  await expect(preview(manifest([{ id: operationId, version }], now), now)).rejects.toThrow(
    /settled or priced/,
  );
});

it("waits for the tracking sample, suggestion or comparison that owns the request", async () => {
  const correlation = crypto.randomUUID();
  const { operationId } = await crashedLookup(correlation);
  const now = later();
  const value = manifest([{ id: operationId, version: (await row(operationId)).version }], now);
  const owned = async (insert: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
    let outcome = "";
    await f.db
      .$transaction(async (tx) => {
        // Only the owner row matters here, not the run, prompt or preview it belongs to.
        await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
        await insert(tx);
        outcome = await unknownCloseoutSnapshot(tx, unknownCloseoutManifest.parse(value), now).then(
          () => "qualifies",
          (error: Error) => error.message,
        );
        throw new Rollback();
      })
      .catch((error) => {
        if (!(error instanceof Rollback)) throw error;
      });
    return outcome;
  };
  const sample = (
    dispatch: string,
    task: string | null = null,
    receipt: string | null = null,
    updatedAt: Date = now,
  ) =>
    owned(
      (tx) => tx.$executeRaw`INSERT INTO ai_tracking_samples
        (id,"publicId","projectId","runId","promptRevisionId",source,engine,"configurationHash",plan,"attemptId",dispatch,"providerTaskId",receipt,"updatedAt")
        VALUES('sample','asm_'||repeat('a',24),'liveowner','run','revision',
          (enum_range(NULL::"AiTrackingSource"))[1],(enum_range(NULL::"AiTrackingEngine"))[1],
          repeat('a',64),'{}',${correlation},${dispatch}::"AiTrackingDispatch",${task},${receipt}::jsonb,${updatedAt})`,
    );
  const suggestion = (state: string, updatedAt: Date = now) =>
    owned(
      (tx) => tx.$executeRaw`INSERT INTO ai_tracking_suggestion_generations
        (id,"publicId","projectId","actorId","entrySource","idempotencyKey","requestHash",preview,"credentialConnectionId","requestedModel","attemptId",state,"updatedAt")
        VALUES('generation','asg_'||repeat('a',24),'liveowner','actor','app','key',repeat('a',64),'{}',${f.connection},'model',${correlation},
          ${state}::"AiTrackingSuggestionGenerationState",${updatedAt})`,
    );
  const comparison = (finishedAt: Date | null) =>
    owned(
      (tx) => tx.$executeRaw`INSERT INTO provider_comparison_sides
        (id,"runId","projectId",provider,"connectionId","attemptIds","finishedAt")
        VALUES(${crypto.randomUUID()},${crypto.randomUUID()},'liveowner','dataforseo',${f.connection},ARRAY[${operationId}]::text[],${finishedAt})`,
    );
  const running = expect.stringContaining("its owner is still running");
  expect(await sample("submission_started")).toEqual(running);
  // A saved provider task is still polled, so its cost can arrive.
  expect(await sample("submission_unknown", "provider-task")).toEqual(running);
  expect(await sample("submission_unknown")).toBe("qualifies");
  expect(await sample("submission_unknown", null, '{"amountUsd":null}')).toBe("qualifies");
  // The answer was unreadable but had a price: closing it as unknown would lose that price.
  expect(await sample("submission_unknown", null, '{"amountUsd":"0.004"}')).toEqual(
    expect.stringContaining("the provider reported its cost"),
  );
  expect(await sample("terminal")).toBe("qualifies");
  expect(await suggestion("submission_started")).toEqual(running);
  expect(await suggestion("failed")).toBe("qualifies");
  // The process died while it waited, so nothing will ever move the owner on.
  const abandoned = new Date(now.getTime() - HOUR);
  expect(await suggestion("submission_started", abandoned)).toBe("qualifies");
  expect(await suggestion("claimed", abandoned)).toEqual(running);
  expect(await sample("submission_started", null, null, abandoned)).toBe("qualifies");
  expect(await sample("submission_started", "provider-task", null, abandoned)).toEqual(running);
  expect(await comparison(null)).toEqual(running);
  expect(await comparison(now)).toBe("qualifies");
});

it("keeps refusing live work that is running, recent or still leased", async () => {
  const attempt = await crashedAttempt();
  const now = later();
  const { version } = await row(attempt.operationId);
  const refused = (at: Date) =>
    expect(preview(manifest([{ id: attempt.operationId, version }], at), at)).rejects.toThrow(
      /qualify/,
    );
  await refused(now);
  await endAbandonedChecks(now);
  await refused(new Date());
  await f.db.$transaction(async (tx) => {
    // Metering writes accept only "UTC", not a server default such as Etc/UTC.
    await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
    await tx.$executeRaw`UPDATE metering_operation
      SET lease_expires_at=${new Date(now.getTime() + HOUR)}
      WHERE namespace=${f.namespace} AND operation_id=${attempt.operationId}`;
  });
  await refused(now);
});
