import "server-only";

// The read limits are client-safe so marketing surfaces can price the same contract; import
// them from here in server code and from ./second-read-limits in client components.
export {
  MAX_RANK_READS_PER_CHECK,
  maxRankCheckCostCents,
  rankCheckMaxReads,
} from "./second-read-limits";

/**
 * Second reads. Google serves some automated searches an altered results page that leaves out
 * sites that really rank. The provider restores those pages (`resolve_poisoned_results`), but a
 * miss on a keyword that ranked in the previous check is still the likeliest sign of a page it did
 * not catch, so that keyword and device is read once more, as is one whose first read returned no
 * results. The best position of the reads wins, and a keyword missing in both reads is reported as
 * missing.
 */
export type SecondReadReason = "missing_after_ranked" | "no_results";

/** Retained with the winning read, so a check that was billed twice explains itself. */
export type RankReadsSummary = {
  reason: SecondReadReason;
  /** The second read returned a page, or failed after a known charge. */
  secondRead: "completed" | "failed";
  /** Position of each read in order; null for a miss and for a read without results. */
  positions: [number | null, number | null];
};

/** A miss is suspect only for a keyword and device that ranked in the previous check. */
export function needsSecondRead(input: {
  maxReads: number;
  previousPosition: number | null;
  position: number | null;
}) {
  return input.maxReads > 1 && input.position === null && input.previousPosition !== null;
}

/** The lower position wins; the first read stands unless the second is strictly better. */
export function bestRankRead<T extends { position: number | null }>(first: T, second: T): T {
  if (second.position === null) return first;
  return first.position === null || second.position < first.position ? second : first;
}

export type SecondReadFailure = "not_sent" | "failed" | "fatal";

/**
 * Runs the first read and, when it qualifies, exactly one more. The callbacks keep every paid
 * decision with the caller: this function never sends a read the caller did not allow.
 */
export async function readRankWithSecondRead<T extends { position: number | null }>(input: {
  read: () => Promise<T>;
  maxReads: number;
  previousPosition: number | null;
  /** True only for a failed first read that returned no results and whose charge is known. */
  repeatAfterFailure: (error: unknown) => boolean;
  /** Local admission for one more provider request; false leaves the first read standing. */
  beforeSecondRead: () => Promise<boolean>;
  /** How a failed second read ended: nothing sent, failed at a known charge, or unknown. */
  classifySecondReadFailure: (error: unknown) => SecondReadFailure;
}): Promise<{ rank: T; reads: RankReadsSummary | null }> {
  let first: T;
  try {
    first = await input.read();
  } catch (error) {
    if (input.maxReads < 2 || !input.repeatAfterFailure(error) || !(await input.beforeSecondRead()))
      throw error;
    try {
      const second = await input.read();
      return {
        rank: second,
        reads: {
          reason: "no_results",
          secondRead: "completed",
          positions: [null, second.position],
        },
      };
    } catch (secondError) {
      if (input.classifySecondReadFailure(secondError) === "not_sent") throw error;
      throw secondError;
    }
  }
  if (
    !needsSecondRead({
      maxReads: input.maxReads,
      previousPosition: input.previousPosition,
      position: first.position,
    }) ||
    !(await input.beforeSecondRead())
  )
    return { rank: first, reads: null };
  let second: T;
  try {
    second = await input.read();
  } catch (error) {
    const failure = input.classifySecondReadFailure(error);
    if (failure === "fatal") throw error;
    return {
      rank: first,
      reads:
        failure === "not_sent"
          ? null
          : { reason: "missing_after_ranked", secondRead: "failed", positions: [null, null] },
    };
  }
  return {
    rank: bestRankRead(first, second),
    reads: {
      reason: "missing_after_ranked",
      secondRead: "completed",
      positions: [first.position, second.position],
    },
  };
}
