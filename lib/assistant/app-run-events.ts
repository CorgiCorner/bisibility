import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { UnsequencedAssistantEvent } from "./run-engine";

/** Text arrives in many small pieces; one row holds what came within this time. */
const FLUSH_MS = 200;
const MAX_DELTA_CHARS = 4_000;

/** PostgreSQL JSON cannot hold NUL, which a model may still print. */
function storable(event: UnsequencedAssistantEvent): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(event).replaceAll("\\u0000", "")) as Prisma.InputJsonObject;
}

/** Appends events after the last stored number. The caller holds the row in this transaction. */
export async function appendRunEvents(
  tx: Prisma.TransactionClient,
  appRun: { runId: string; lastSeq: number },
  events: readonly UnsequencedAssistantEvent[],
) {
  if (!events.length) return appRun.lastSeq;
  const lastSeq = appRun.lastSeq + events.length;
  await tx.assistantRunEvent.createMany({
    data: events.map((event, index) => ({
      payload: storable(event),
      runId: appRun.runId,
      seq: appRun.lastSeq + index + 1,
    })),
  });
  await tx.assistantAppRun.update({ data: { lastSeq }, where: { runId: appRun.runId } });
  return lastSeq;
}

/**
 * Stores what the engine emits, in order. A writer that lost its claim stops writing and calls
 * onLost, so two workers can never mix their events in one stream.
 */
export function appRunEventWriter(claim: { runId: string; phase: number }, onLost: () => void) {
  let pending: UnsequencedAssistantEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let lost = false;

  const write = async (batch: UnsequencedAssistantEvent[]) => {
    await prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ lastSeq: number }[]>`
        SELECT "lastSeq" FROM assistant_app_runs
        WHERE "runId" = ${claim.runId} AND state = 'running' AND phase = ${claim.phase}
        FOR UPDATE`;
      if (row) await appendRunEvents(tx, { lastSeq: row.lastSeq, runId: claim.runId }, batch);
      else lost = true;
    });
    if (lost) onLost();
  };
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    chain = chain.then(async () => {
      const batch = pending;
      pending = [];
      if (!batch.length || lost) return;
      // One retry covers a dropped database connection; the answer itself is stored elsewhere.
      await write(batch)
        .catch(() => write(batch))
        .catch(() => {
          lost = true;
          onLost();
        });
    });
    return chain;
  };
  return {
    emit(event: UnsequencedAssistantEvent) {
      const last = pending.at(-1);
      if (
        event.type === "text.delta" &&
        last?.type === "text.delta" &&
        last.messageId === event.messageId &&
        last.delta.length + event.delta.length <= MAX_DELTA_CHARS
      )
        pending[pending.length - 1] = { ...last, delta: last.delta + event.delta };
      else pending.push(event);
      if (event.type !== "text.delta") void flush();
      else timer ??= setTimeout(() => void flush(), FLUSH_MS);
    },
    /** Waits until everything emitted so far is stored. */
    flush,
    lost: () => lost,
  };
}

/** Deletes streams nobody can still be reading; messages and runs keep the full answer. */
export async function purgeRunEvents(now = new Date(), days = 7) {
  const removed = await prisma.$executeRaw`
    DELETE FROM assistant_run_events e USING (
      SELECT ev."runId", ev.seq FROM assistant_run_events ev
      JOIN assistant_app_runs r ON r."runId" = ev."runId"
      WHERE r.state = 'done' AND ev."createdAt" < ${new Date(now.getTime() - days * 86_400_000)}
      ORDER BY ev."createdAt" LIMIT 5000
    ) old WHERE e."runId" = old."runId" AND e.seq = old.seq`;
  return removed;
}
