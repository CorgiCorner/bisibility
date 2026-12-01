import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { type SettledQueuedPrice, secondReadConsentRemainder } from "./queued-second-read";
import { retainedRankPayment } from "./runs/payment-runtime";

/**
 * Cents left of this check's own sealed consent after its first read, when that alone pays
 * for one more read quoted at `providerQuoteCents`; otherwise null. Credits compare the
 * customer price actually charged with the customer price of the repeat, own-key compares
 * provider cents. A consent sealed before `reads` existed, or a price we cannot see, funds no
 * second read.
 */
export async function queuedSecondReadRemainder(
  checkId: string,
  firstTaskId: string,
  providerCostCents: Prisma.Decimal | number | null,
  providerQuoteCents: Prisma.Decimal | number | string,
  settledPlatformPrice: (
    taskId: string,
    providerQuoteCents: string,
  ) => Promise<SettledQueuedPrice | null>,
): Promise<Prisma.Decimal | null> {
  const retained = await retainedRankPayment(checkId);
  if (!retained) return null;
  const { consent, target } = retained;
  const unit = consent.option.payableUnit;
  const quote = new Prisma.Decimal(providerQuoteCents).toFixed(4);
  const platform =
    consent.option.fundingSource === "platform"
      ? await settledPlatformPrice(firstTaskId, quote)
      : null;
  const settled =
    consent.option.fundingSource === "platform"
      ? (platform?.chargedCents ?? null)
      : providerCostCents == null
        ? null
        : new Prisma.Decimal(providerCostCents).toFixed();
  return secondReadConsentRemainder({
    amount: target.amount,
    currencyCode: unit.kind === "currency" ? unit.code : undefined,
    fundingSource: consent.option.fundingSource,
    nextReadCents:
      consent.option.fundingSource === "platform" ? (platform?.nextReadCents ?? null) : quote,
    reads: target.reads,
    settledCents: settled,
  });
}
