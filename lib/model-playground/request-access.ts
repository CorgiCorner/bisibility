import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { activationRefusalOf } from "@/lib/operations/access-error";
import {
  assertRequestAccess,
  assertRequestAccessInTransaction,
} from "@/lib/operations/access-extension";
import { ModelAdmissionRefusal } from "./payment";

/**
 * Every Model Playground path that can reach a provider passes the shared request gate first,
 * whatever funds the column. A refused account gets the typed activation_required refusal, so
 * admission and the dispatch fence record it like any other reason; other failures propagate.
 */
export async function assertModelRequestAccess(
  projectId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const refusal = await activationRefusalOf(
    tx ? assertRequestAccessInTransaction(tx, projectId) : assertRequestAccess(projectId),
  );
  if (refusal) throw new ModelAdmissionRefusal("activation_required");
}
