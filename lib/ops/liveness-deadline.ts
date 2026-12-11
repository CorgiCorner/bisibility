const DEFAULT_WORKER_LIVENESS_TIMEOUT_MS = 200;
// A fresh serverless instance loads the Redis module and opens TCP, TLS and AUTH before its first
// GET. That routinely takes longer than the read budget, so connecting gets its own, longer one:
// a cold start is not evidence that the heartbeat is unreadable.
export const WORKER_LIVENESS_CONNECT_TIMEOUT_MS = 1_500;

/** Deadline for the heartbeat GET once a Redis client is ready. */
export function workerLivenessTimeoutMs() {
  const name = "WORKER_LIVENESS_TIMEOUT_MS";
  const trimmed = process.env.WORKER_LIVENESS_TIMEOUT_MS?.trim();
  if (!trimmed) return DEFAULT_WORKER_LIVENESS_TIMEOUT_MS;
  if (!/^\d+$/.test(trimmed)) throw new Error(`${name} must be an integer`);

  const parsed = Number(trimmed);
  const range = { min: 1, max: 60_000 };
  if (!Number.isSafeInteger(parsed) || parsed < range.min || parsed > range.max) {
    throw new Error(`${name} must be between ${range.min} and ${range.max}`);
  }
  return parsed;
}

/** Resolves to undefined when the deadline wins; the operation keeps running in the background. */
export async function resolveBeforeDeadline<T>(
  operation: Promise<T>,
  timeoutMs: number,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
