import { describe, expect, it } from "vitest";
import {
  createTimedAbortSignal,
  dataForSeoLiveTimeoutMs,
  remainingBudgetMs,
} from "./execution-budget";

describe("SERP execution budget", () => {
  it("scales DataForSEO live timeout by depth with a 30s floor", () => {
    expect(dataForSeoLiveTimeoutMs(10)).toBe(30_000);
    expect(dataForSeoLiveTimeoutMs(20)).toBe(30_000);
    expect(dataForSeoLiveTimeoutMs(50)).toBe(75_000);
    expect(dataForSeoLiveTimeoutMs(100)).toBe(150_000);
  });

  it("clamps step timeouts against remaining deadline budget", () => {
    expect(remainingBudgetMs(undefined, 75_000, 1_000)).toBe(75_000);
    expect(remainingBudgetMs(10_000, 75_000, 2_000)).toBe(8_000);
    expect(remainingBudgetMs(1_000, 75_000, 5_000)).toBe(1);
  });

  it("propagates parent cancellation without leaking timeout timers", () => {
    const parent = new AbortController();
    const { signal, cleanup } = createTimedAbortSignal(60_000, parent.signal);
    expect(signal.aborted).toBe(false);
    parent.abort();
    expect(signal.aborted).toBe(true);
    cleanup();
  });
});
