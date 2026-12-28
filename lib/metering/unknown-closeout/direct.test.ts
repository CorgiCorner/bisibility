import { describe, expect, it } from "vitest";
import { type DirectCloseoutProof, directCloseoutRefusal } from "./direct";

const now = new Date("2026-12-01T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60000);

type Row = Parameters<typeof directCloseoutRefusal>[0];
const liveCheck: Row = {
  state: "dispatch_intended",
  input: { operation: "serp.google.organic.live.advanced", correlationId: "check" },
  receipts: 0n,
  created_at: minutesAgo(20),
  rank_check_id: "check",
  rank_status: "failed",
};
const liveProof: DirectCloseoutProof = {
  receiptCertainty: null,
  feature: "rank_check",
  rankCheckId: "check",
  executionMode: "live",
  identityTaskId: null,
  owners: [],
};
const lookup: Row = {
  ...liveCheck,
  input: { operation: "backlinks.summary.live", correlationId: "lookup" },
  created_at: minutesAgo(61),
  rank_check_id: null,
  rank_status: null,
};
const lookupProof: DirectCloseoutProof = {
  ...liveProof,
  feature: "backlinks",
  rankCheckId: null,
  executionMode: null,
};
const refusal = (row: Partial<Row>, proof: Partial<DirectCloseoutProof>, base = "check") =>
  directCloseoutRefusal(
    { ...(base === "check" ? liveCheck : lookup), ...row },
    { ...(base === "check" ? liveProof : lookupProof), ...proof },
    now,
  );

describe("direct closeout proof", () => {
  it("accepts a finished live check and an old lookup, answered or not", () => {
    const unpriced = { state: "pending", receipts: 1n };
    expect(refusal({}, {})).toBeNull();
    expect(refusal({ rank_status: "completed" }, {})).toBeNull();
    expect(refusal(unpriced, { receiptCertainty: "unknown" })).toBeNull();
    expect(refusal({}, {}, "lookup")).toBeNull();
    expect(refusal(unpriced, { receiptCertainty: "unknown" }, "lookup")).toBeNull();
  });

  it.each([
    ["reserved work", { state: "reserved" }, {}],
    ["a settled request", { state: "settled", receipts: 1n }, { receiptCertainty: "measured" }],
    ["a priced receipt", { state: "pending", receipts: 1n }, { receiptCertainty: "measured" }],
    ["an estimated receipt", { state: "pending", receipts: 1n }, { receiptCertainty: "estimated" }],
  ])("refuses %s", (_name, row, proof) => {
    expect(refusal(row, proof)).toMatch(/settled or priced/);
  });

  it("refuses a check that is running, queued or not the original owner", () => {
    expect(refusal({ rank_status: "running" }, {})).toMatch(/still running/);
    expect(refusal({}, { rankCheckId: "other" })).toMatch(/live request/);
    expect(refusal({}, { executionMode: "queued" })).toMatch(/live request/);
    expect(refusal({}, { executionMode: null })).toMatch(/live request/);
    expect(refusal({}, { identityTaskId: "task" })).toMatch(/queued task/);
  });

  it("needs more time when the check was deleted or nothing owns the request", () => {
    const deleted = { rank_check_id: null, rank_status: null };
    expect(refusal(deleted, {})).toMatch(/less than an hour/);
    expect(refusal({ ...deleted, created_at: minutesAgo(61) }, {})).toBeNull();
    expect(refusal({ created_at: minutesAgo(59) }, {}, "lookup")).toMatch(/less than an hour/);
  });

  it("treats an owner that waited over an hour for an answer as abandoned", () => {
    const waiting = (minutes: number) => ({
      feature: "ai_tracking",
      owners: [
        {
          kind: "suggestion" as const,
          finished: false,
          priced: false,
          waitingSince: minutesAgo(minutes).getTime(),
        },
      ],
    });
    expect(refusal({}, waiting(59), "lookup")).toMatch(/still running/);
    expect(refusal({}, waiting(60), "lookup")).toBeNull();
  });

  it("never closes local scans or a provider task without a finished owner", () => {
    const task = { input: { operation: "ai_optimization.chat_gpt.llm_scraper.task_post" } };
    const sample = (finished: boolean, priced = false) => ({
      owners: [{ kind: "tracking_sample" as const, finished, priced, waitingSince: null }],
    });
    expect(refusal({}, { feature: "local_scan" }, "lookup")).toMatch(/local scans/);
    expect(refusal(task, {}, "lookup")).toMatch(/without its owner/);
    // The operation that prompt tracking and prompt suggestions really store.
    const tracking = { input: { operation: "ai_tracking" } };
    const proof = { feature: "ai_tracking" };
    expect(refusal(tracking, proof, "lookup")).toMatch(/without its owner/);
    expect(refusal(tracking, { ...proof, ...sample(false) }, "lookup")).toMatch(/still running/);
    expect(refusal(tracking, { ...proof, ...sample(true) }, "lookup")).toBeNull();
    expect(refusal(tracking, { ...proof, ...sample(true, true) }, "lookup")).toMatch(
      /reported its cost/,
    );
  });
});
