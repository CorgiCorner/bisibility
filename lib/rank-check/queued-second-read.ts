import { Prisma } from "@/lib/generated/prisma/client";
import type { SecondReadReason } from "./second-read";
import { bestRankRead } from "./second-read";

/** Result held on the first task until its repeat is collected, skipped, or the window ends. */
export type HeldQueuedRead = {
  kind: "result" | "failure";
  reason: SecondReadReason;
  position: number | null;
  rankingUrl: string | null;
  costCents: number | null;
  providerCostCents: number | null;
  checkedAt: string;
  requestedDepth: number;
  previousPosition: number | null;
  comparisonAllowed: boolean;
  predecessorRankCheckId: string | null;
  raw: unknown;
  organicRanks: unknown;
  observation: unknown;
  message?: string;
  errorCode?: string;
  previousRankingUrl?: string | null;
  previousRaw?: unknown;
};

/**
 * Whether this first read waits for one repeat. A project that allows only one read, a repeat
 * itself, and a hit that was never ranked before all stay on the first result.
 */
export function queuedSecondReadReason(input: {
  enabled: boolean;
  readOrdinal: number;
  maxReads: number;
  position: number | null;
  previousPosition: number | null;
  noResult: boolean;
  costKnown: boolean;
}): SecondReadReason | null {
  if (!input.enabled || input.readOrdinal !== 1 || input.maxReads < 2) return null;
  if (input.position === null && input.previousPosition !== null) return "missing_after_ranked";
  if (input.noResult && input.costKnown) return "no_results";
  return null;
}

/**
 * Customer cents a queued Credits first read was charged, and the customer price of one more
 * read at the same frozen pricing. Null while the charge is unknown.
 */
export type SettledQueuedPrice = { chargedCents: string; nextReadCents: string };

/**
 * What is left of one check's sealed consent for one more read, or null when that read is not
 * fully funded by this check alone. Credits compare customer cents, own-key provider cents.
 * Absent `reads`, an unknown settled or next-read price, a non-currency own-key quote, and a
 * first read charged above its sealed per-read share fund nothing.
 */
export function secondReadConsentRemainder(input: {
  reads?: number;
  amount: string;
  fundingSource: string;
  currencyCode?: string;
  settledCents: string | number | null;
  nextReadCents: string | number | null;
}): Prisma.Decimal | null {
  if (input.reads == null || input.reads < 2) return null;
  if (input.settledCents == null || input.nextReadCents == null) return null;
  const cap =
    input.fundingSource === "platform"
      ? new Prisma.Decimal(input.amount)
      : input.fundingSource === "byok" && input.currencyCode === "USD"
        ? new Prisma.Decimal(input.amount).times(100)
        : null;
  if (!cap) return null;
  const settled = new Prisma.Decimal(input.settledCents);
  // The sealed amount is reads x the per-read price. A first read above that share was
  // already charged part of the repeat's money, so it gets no repeat.
  if (settled.greaterThan(cap.dividedBy(input.reads))) return null;
  const left = cap.minus(settled);
  if (!left.greaterThan(0) || left.lessThan(input.nextReadCents)) return null;
  return left;
}

export function queuedReadCost(first: number | null, second: number | null) {
  if (first === null && second === null) return null;
  return (first ?? 0) + (second ?? 0);
}

export function winningQueuedRead<T extends { position: number | null }>(first: T, second: T) {
  return bestRankRead(first, second);
}

export function parseHeldQueuedRead(value: unknown): HeldQueuedRead | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const reason = row.reason;
  const kind = row.kind;
  const position = row.position;
  if (reason !== "missing_after_ranked" && reason !== "no_results") return null;
  if (kind !== "result" && kind !== "failure") return null;
  if (position !== null && typeof position !== "number") return null;
  if (typeof row.checkedAt !== "string" || typeof row.requestedDepth !== "number") return null;
  return {
    kind,
    reason,
    position,
    rankingUrl: typeof row.rankingUrl === "string" ? row.rankingUrl : null,
    costCents: typeof row.costCents === "number" ? row.costCents : null,
    providerCostCents: typeof row.providerCostCents === "number" ? row.providerCostCents : null,
    checkedAt: row.checkedAt,
    requestedDepth: row.requestedDepth,
    previousPosition: typeof row.previousPosition === "number" ? row.previousPosition : null,
    comparisonAllowed: row.comparisonAllowed === true,
    predecessorRankCheckId:
      typeof row.predecessorRankCheckId === "string" ? row.predecessorRankCheckId : null,
    raw: row.raw ?? null,
    organicRanks: row.organicRanks ?? null,
    observation: row.observation ?? null,
    ...(typeof row.message === "string" ? { message: row.message } : {}),
    ...(typeof row.errorCode === "string" ? { errorCode: row.errorCode } : {}),
    ...(typeof row.previousRankingUrl === "string"
      ? { previousRankingUrl: row.previousRankingUrl }
      : {}),
    ...(row.previousRaw !== undefined ? { previousRaw: row.previousRaw } : {}),
  };
}
