export const SERP_ACTIVITY_BUDGET_MS = 14 * 60_000;
export const SERP_INLINE_BUDGET_MS = 245_000;

/** Scale DataForSEO live wait budget by requested SERP depth (30s at 10-20, 75s at 50, 150s at 100). */
export function dataForSeoLiveTimeoutMs(depth: number): number {
  return Math.max(30_000, Math.ceil(depth / 10) * 15_000);
}

/** Clamp a step timeout against an overall execution deadline when one is present. */
export function remainingBudgetMs(
  deadlineAtMs: number | undefined,
  fallbackMs: number,
  now = Date.now(),
): number {
  if (deadlineAtMs === undefined) return fallbackMs;
  return Math.max(1, Math.min(fallbackMs, deadlineAtMs - now));
}

/** Compose a per-call timeout AbortSignal with an optional parent cancellation signal. */
export function createTimedAbortSignal(timeoutMs: number, parentSignal?: AbortSignal) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}
