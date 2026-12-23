import "server-only";
import { type AppTokenPrincipal, principalScopes } from "@/lib/api/app-principal";
import { assistantWire } from "@/lib/api/assistant-wire";
import { prisma } from "@/lib/db/prisma";
import { AssistantRequestError, assistantProject } from "./access";
import { ASSISTANT_STREAM_CONTENT_TYPE } from "./wire";

/** The reader reconnects with its last number, so one connection may be short. */
const CONNECTION_MS = 55_000;
const HEARTBEAT_MS = 10_000;
const FAST_POLL_MS = 250;
const SLOW_POLL_MS = 1_000;
const BATCH = 200;

/** Reads the stored events of a run. Closing the connection never touches the run itself. */
export async function appRunEventStream(
  principal: AppTokenPrincipal,
  projectPublicId: string,
  runId: string,
  after: number,
  request: Pick<Request, "signal">,
) {
  const project = await assistantProject(projectPublicId, principal.userId);
  const owned = await prisma.assistantAppRun.findFirst({
    select: { runId: true },
    where: { run: { projectId: project.id, userId: principal.userId }, runId },
  });
  if (!owned) throw new AssistantRequestError("permission_denied", 404);

  const allowed = async () => {
    const access = await assistantProject(projectPublicId, principal.userId).catch(() => null);
    return Boolean(access && (await principalScopes(principal, access.role)));
  };
  const encoder = new TextEncoder();
  let cancelled = false;
  let wake: () => void = () => undefined;
  const stop = () => {
    cancelled = true;
    wake();
  };
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  request.signal.addEventListener("abort", stop, { once: true });
  if (request.signal.aborted) stop();

  const pump = async (output: ReadableStreamDefaultController<Uint8Array>) => {
    const deadline = Date.now() + CONNECTION_MS;
    let cursor = after;
    let sentAt = Date.now();
    const send = (event: object) => {
      output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      sentAt = Date.now();
    };
    while (!cancelled) {
      // The state is read before the events, so an end is only believed once its events are sent.
      const state = await prisma.assistantAppRun.findUnique({
        select: { lastSeq: true, state: true },
        where: { runId },
      });
      const events = await prisma.assistantRunEvent.findMany({
        orderBy: { seq: "asc" },
        take: BATCH,
        where: { runId, seq: { gt: cursor } },
      });
      for (const { payload, seq } of events) {
        send({ ...(assistantWire(payload) as object), seq });
        cursor = seq;
      }
      if (events.length === BATCH) continue;
      if (!state || (["waiting", "done"].includes(state.state) && cursor >= state.lastSeq)) return;
      if (Date.now() >= deadline) return;
      if (Date.now() - sentAt >= HEARTBEAT_MS) {
        // A sign-out or a lost membership also ends reading, not only the next model step.
        if (!(await allowed())) return;
        send({ seq: cursor, type: "heartbeat" });
      }
      await pause(events.length || Date.now() - sentAt < 5_000 ? FAST_POLL_MS : SLOW_POLL_MS);
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    cancel: stop,
    start(output) {
      void pump(output)
        .catch(() => undefined)
        .finally(() => {
          request.signal.removeEventListener("abort", stop);
          try {
            output.close();
          } catch {
            // The reader is already gone.
          }
        });
    },
  });
  return new Response(stream, {
    headers: {
      "cache-control": "no-store, no-transform",
      "content-type": ASSISTANT_STREAM_CONTENT_TYPE,
      "x-accel-buffering": "no",
    },
  });
}
