import "server-only";
import { type AgentReport, Prisma } from "@/lib/generated/prisma/client";
import { type CanonicalUsage, readCanonicalUsage } from "@/lib/metering/usage-read";
import { closedUnknownUsage } from "@/lib/provider-usage/uncertainty-closeout-state";

/** The provider reported a usable cost for this request. */
export function recorded(receipt: CanonicalUsage) {
  return (
    receipt.measurementStatus === "recorded" &&
    Number.isFinite(Number(receipt.costCents)) &&
    Number(receipt.costCents) >= 0 &&
    receipt.usageQuantity !== null
  );
}

/**
 * An operator closed the requests that keep this report unresolved. A report that may still run,
 * or whose costs are all known, is not one of these.
 */
export async function closedByOperator(tx: Prisma.TransactionClient, row: AgentReport) {
  const provenance = row.provenance as Record<string, unknown>;
  const { connectionId, usageTags: tags } = provenance;
  if (
    (provenance.actualCostState === "pending" &&
      (!Number.isFinite(provenance.executionDeadlineAt) ||
        Number(provenance.executionDeadlineAt) >= Date.now())) ||
    typeof connectionId !== "string" ||
    !Array.isArray(tags) ||
    !tags.length ||
    tags.some((tag) => typeof tag !== "string")
  )
    return false;
  const scope = Prisma.sql`"projectId"=${row.projectId} AND "connectionId"=${connectionId}
    AND feature='prompt_explorer' AND tag IN (${Prisma.join(tags)})`;
  const requests = await readCanonicalUsage(scope, tx);
  const closed = new Set(
    (await readCanonicalUsage(Prisma.sql`${scope} AND ${closedUnknownUsage}`, tx)).map(
      (request) => request.id,
    ),
  );
  return (
    closed.size > 0 &&
    tags.every((tag) => requests.some((request) => request.tag === tag)) &&
    requests.every((request) => closed.has(request.id) || recorded(request))
  );
}
