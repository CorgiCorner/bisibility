import "server-only";
import { assistantRunLifetime } from "./run-control";
import {
  type EngineInput,
  executeAssistantRun,
  type UnsequencedAssistantEvent,
} from "./run-engine";
import { ASSISTANT_STREAM_CONTENT_TYPE } from "./wire";

/** Stream lifetime owns generation; a disconnected reader aborts the upstream provider. */
export function assistantRunStream(
  input: Omit<EngineInput, "signal" | "timedOut" | "emit">,
  request: Request,
) {
  const lifetime = assistantRunLifetime(input.run.id, request.signal);
  let sequence = 0,
    closed = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(output) {
      const emit = (event: UnsequencedAssistantEvent) => {
        if (closed) return;
        try {
          output.enqueue(encoder.encode(`${JSON.stringify({ ...event, seq: ++sequence })}\n`));
        } catch {
          closed = true;
          lifetime.abort();
        }
      };
      void executeAssistantRun({
        ...input,
        signal: lifetime.signal,
        timedOut: lifetime.timedOut,
        emit,
      })
        .catch(() =>
          emit({
            type: "error",
            error: { code: "internal", message: "Assistant request failed." },
          }),
        )
        .finally(() => {
          lifetime.dispose();
          if (!closed) {
            closed = true;
            try {
              output.close();
            } catch {}
          }
        });
    },
    cancel() {
      closed = true;
      lifetime.abort();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": ASSISTANT_STREAM_CONTENT_TYPE,
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
