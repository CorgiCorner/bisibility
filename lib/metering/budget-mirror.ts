import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { finalReceiptJoin } from "@/lib/provider-usage/reconcile-state";
import { closedUnknownAccounting } from "@/lib/provider-usage/uncertainty-closeout-state";

/** Credential custody may change only after every original paid operation has final evidence
 * or an operator recorded that its cost stays unknown. */
export async function guardConnectionFundingMutation(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  connectionId: string,
) {
  await tx.$queryRaw`SELECT id FROM provider_connections WHERE id=${connectionId} FOR UPDATE`;
  const [unresolved] = await tx.$queryRaw<
    { count: bigint }[]
  >`SELECT count(*) FROM metering_paid_attempt_context c JOIN metering_operation o
    ON o.namespace=c.namespace AND o.operation_id=c.operation_id AND c.context->>'connectionId'=${connectionId}
    ${finalReceiptJoin}
    WHERE o.state IN ('reserved','dispatch_intended','pending') AND NOT ${closedUnknownAccounting}`;
  if (unresolved?.count && unresolved.count > 0n)
    throw new Error("Provider credential custody has unresolved paid operations");
}
