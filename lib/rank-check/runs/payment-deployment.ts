import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  RankPaymentPolicy,
  RankPaymentTarget,
} from "@/lib/rank-check/runs/payment-policy-contract";

export type { RankPaymentPolicy, RankPaymentTarget };

export async function quoteRankPayment(
  _provider: string,
  _targets: readonly RankPaymentTarget[],
  _db?: Prisma.TransactionClient,
): Promise<RankPaymentPolicy | null> {
  return null;
}
