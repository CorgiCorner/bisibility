import { describe, expect, it } from "vitest";
import {
  queuedReadCost,
  queuedSecondReadReason,
  secondReadConsentRemainder,
  winningQueuedRead,
} from "./queued-second-read";

const ready = {
  costKnown: true,
  enabled: true,
  maxReads: 2,
  noResult: false,
  position: null as number | null,
  previousPosition: 3 as number | null,
  readOrdinal: 1,
};

describe("secondReadConsentRemainder", () => {
  const open = {
    amount: "0.0200",
    currencyCode: "USD",
    fundingSource: "byok",
    reads: 2 as number | undefined,
    settledCents: "0.8000" as string | null,
    nextReadCents: "1.0000" as string | null,
  };

  it("leaves the unsettled part of a two-read consent", () => {
    // 0.0200 dollars is 2.0000 cents; 2.0000 - 0.8000 = 1.2000.
    expect(secondReadConsentRemainder(open)?.toFixed(4)).toBe("1.2000");
    expect(
      secondReadConsentRemainder({
        ...open,
        amount: "2.0000",
        fundingSource: "platform",
        settledCents: "1.0000",
      })?.toFixed(4),
    ).toBe("1.0000");
  });

  it("funds nothing when the consent has no reads field or the settled price is unknown", () => {
    expect(secondReadConsentRemainder({ ...open, reads: undefined })).toBeNull();
    expect(secondReadConsentRemainder({ ...open, reads: 1 })).toBeNull();
    expect(secondReadConsentRemainder({ ...open, settledCents: null })).toBeNull();
    expect(secondReadConsentRemainder({ ...open, currencyCode: "EUR" })).toBeNull();
    expect(secondReadConsentRemainder({ ...open, nextReadCents: null })).toBeNull();
  });

  it("funds nothing when the remainder cannot pay for the whole repeat", () => {
    expect(secondReadConsentRemainder({ ...open, nextReadCents: "1.2000" })?.toFixed(4)).toBe(
      "1.2000",
    );
    expect(secondReadConsentRemainder({ ...open, nextReadCents: "1.2001" })).toBeNull();
  });

  it("funds nothing when the first read was charged above its sealed per-read share", () => {
    const credits = { ...open, amount: "2.0000", fundingSource: "platform", nextReadCents: "0.5" };
    expect(secondReadConsentRemainder({ ...credits, settledCents: "1.0000" })?.toFixed(4)).toBe(
      "1.0000",
    );
    // 1.0001 leaves 0.9999, which still covers a 0.5 repeat; the share rule alone refuses it.
    expect(secondReadConsentRemainder({ ...credits, settledCents: "1.0001" })).toBeNull();
    expect(secondReadConsentRemainder({ ...open, settledCents: "1.0001" })).toBeNull();
  });
});

describe("queuedSecondReadReason", () => {
  it("repeats a ranked keyword that is missing, and a read that returned nothing", () => {
    expect(queuedSecondReadReason(ready)).toBe("missing_after_ranked");
    expect(queuedSecondReadReason({ ...ready, noResult: true, previousPosition: null })).toBe(
      "no_results",
    );
  });

  it("returns null when the project allows only one read", () => {
    expect(queuedSecondReadReason({ ...ready, maxReads: 1 })).toBeNull();
  });

  it("does not repeat a hit, a second read, or a check that was never ranked", () => {
    expect(queuedSecondReadReason({ ...ready, position: 4 })).toBeNull();
    expect(queuedSecondReadReason({ ...ready, readOrdinal: 2 })).toBeNull();
    expect(queuedSecondReadReason({ ...ready, previousPosition: null })).toBeNull();
    expect(queuedSecondReadReason({ ...ready, enabled: false })).toBeNull();
    expect(
      queuedSecondReadReason({
        ...ready,
        costKnown: false,
        noResult: true,
        previousPosition: null,
      }),
    ).toBeNull();
  });
});

describe("queued read winner", () => {
  it("keeps the better position and sums known costs", () => {
    expect(winningQueuedRead({ position: 8 }, { position: 2 }).position).toBe(2);
    expect(winningQueuedRead({ position: 2 }, { position: null }).position).toBe(2);
    expect(queuedReadCost(1.2, 0.4)).toBeCloseTo(1.6);
    expect(queuedReadCost(null, null)).toBeNull();
    expect(queuedReadCost(1, null)).toBe(1);
  });
});
