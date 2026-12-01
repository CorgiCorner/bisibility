import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { Clock } from "@usagekit/store";
import {
  createPrismaPostgresDriver,
  createPostgresStore as createSharedPostgresStore,
} from "@usagekit/store-postgres";
import { billingImports } from "./billing";
import { type Counters, transactions } from "./host-sql";
import { storeOperationsReader } from "./operations";
import { budgetSnapshotDriver, budgetSnapshotStatusReader } from "./read-snapshot";
import { utcPostgresDriver } from "./timestamp-policy";

export async function createPostgresStore({
  prisma,
  clock,
  schema = "public",
  counters = { statements: 0, changes: 0n, rowsRead: 0 },
  testHooks,
}: {
  prisma: PrismaClient;
  clock: Clock;
  schema?: string;
  counters?: Counters;
  testHooks?: { afterOperationWrite?: () => void };
}) {
  const driver = budgetSnapshotDriver(
    utcPostgresDriver(createPrismaPostgresDriver(prisma), schema),
  );
  const store = await createSharedPostgresStore({
    driver,
    clock,
    schema,
    counters,
    testHooks,
  });
  // Invoice corrections retain the host's funding-specific budget measurement.
  const { importBilling } = billingImports(
    transactions(prisma, schema, counters),
    clock,
    testHooks?.afterOperationWrite,
  );
  return {
    ...store,
    importBilling,
    listOperations: storeOperationsReader(driver, schema, counters, clock),
    applicableBudgets: budgetSnapshotStatusReader(store.applicableBudgets),
  };
}
