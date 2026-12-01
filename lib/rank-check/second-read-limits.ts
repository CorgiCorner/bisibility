/**
 * Client-safe half of the second-read contract. `lib/rank-check/second-read.ts`
 * re-exports everything below, so server code keeps importing from there; this
 * module exists because marketing surfaces price the same limits in the browser.
 */

/** The most reads one check may make: the first read plus one second read. */
export const MAX_RANK_READS_PER_CHECK = 2;

/** The provider whose rank tasks carry the altered-results restoration. */
const SECOND_READ_PROVIDER = "dataforseo";

/**
 * Reads one check of this connection can make, which is also what its quote must cover. Every
 * DataForSEO check may be read twice, queued or live, including one funded by Credits. A project
 * can turn the second read off.
 */
export function rankCheckMaxReads(connection: {
  provider: string;
  hosted: boolean;
  restoreAlteredSerpResults?: boolean;
}): 1 | typeof MAX_RANK_READS_PER_CHECK {
  if (connection.restoreAlteredSerpResults === false) return 1;
  return connection.provider === SECOND_READ_PROVIDER ? MAX_RANK_READS_PER_CHECK : 1;
}

/** The most one check can cost: every read it may make at the price of one read. */
export function maxRankCheckCostCents(perReadCents: number, maxReads: number): number;
export function maxRankCheckCostCents(perReadCents: number | null, maxReads: number): number | null;
export function maxRankCheckCostCents(perReadCents: number | null, maxReads: number) {
  return perReadCents === null ? null : perReadCents * maxReads;
}
