import type { PaymentAmount } from "@/lib/action-payment/contract";
import { creditPaymentUnit } from "@/lib/action-payment/options";
import { actionPaymentReceiptSchema } from "@/lib/action-payment/schema";
import { creditMillisToCents } from "@/lib/format/credit-count";
import type { HistoryCost } from "./contract";

function centsAmount(cents: number): PaymentAmount {
  const negative = cents < 0;
  const absolute = Math.abs(cents);
  const whole = Math.trunc(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  return {
    certainty: "measured",
    unit: { kind: "currency", code: "USD" },
    value: `${negative ? "-" : ""}${whole}.${fraction}`,
  };
}

/** A missing receipt is unknown. A free or zero charge is the stored "cached" marker. */
export function historyCostFromReceipt(value: unknown, cached = false): HistoryCost {
  const parsed = actionPaymentReceiptSchema.safeParse(value);
  if (!parsed.success) return cached ? { kind: "cached" } : { kind: "unknown" };
  const charge = parsed.data.charge;
  if (cached || parsed.data.state === "free" || charge.certainty === "free")
    return { kind: "cached" };
  if (charge.certainty === "unknown" || charge.value === null) return { kind: "unknown" };
  return { kind: "amount", amount: charge };
}

export function historyCostFromCents(cents: number | null): HistoryCost {
  if (cents === 0) return { kind: "cached" };
  if (cents == null || !Number.isFinite(cents)) return { kind: "unknown" };
  return { kind: "amount", amount: centsAmount(cents) };
}

/** Exact dollars from ledger units (0.0001 cent), trimmed to at least the two minor digits. */
function ledgerDollars(units: bigint): string {
  const whole = units / 1_000_000n;
  const fraction = String(units % 1_000_000n)
    .padStart(6, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");
  return `${whole}.${fraction}`;
}

/**
 * Hosted charges stay in Credits and own-key charges stay in dollars, so a sub-cent charge keeps
 * its exact value and a mixed run shows both units instead of one sum.
 */
export function historyCostFromFunding(
  cost: { credits: bigint; ownKey: bigint } | null,
): HistoryCost {
  if (cost === null || cost.credits < 0n || cost.ownKey < 0n) return { kind: "unknown" };
  if (cost.credits === 0n && cost.ownKey === 0n) return { kind: "cached" };
  const credits: PaymentAmount = {
    certainty: "measured",
    unit: creditPaymentUnit,
    value: creditMillisToCents(cost.credits),
  };
  const dollars: PaymentAmount = {
    certainty: "measured",
    unit: { kind: "currency", code: "USD" },
    value: ledgerDollars(cost.ownKey),
  };
  if (cost.credits === 0n) return { kind: "amount", amount: dollars };
  return cost.ownKey === 0n
    ? { kind: "amount", amount: credits }
    : { kind: "amount", amount: credits, additional: dollars };
}
