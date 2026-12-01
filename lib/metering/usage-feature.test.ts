import type { Prisma } from "@/lib/generated/prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { createUsageTables, seedTestUsage } from "./usage.test-fixture";
import { hasConfirmedProviderSpend } from "./usage-read";
import { canonicalUsageSql } from "./usage-sql";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: query } }));
vi.mock("./runtime", () => ({ meteringNamespace: () => "default" }));
const db = new PGlite();
beforeEach(async () => {
  await db.exec(
    "DROP TABLE IF EXISTS metering_paid_attempt_context, metering_measurement, metering_receipt, metering_operation",
  );
  await createUsageTables(db);
});
afterAll(async () => {
  await db.close();
});

test("catalog operation identifiers retain their independent business reporting feature", async () => {
  await seedTestUsage(db, {
    id: "catalog",
    feature: "serp.google.organic.live.advanced",
    costCents: 2,
  });
  await db.query(
    "UPDATE metering_paid_attempt_context SET context=context || $1::jsonb WHERE operation_id='catalog'",
    [JSON.stringify({ feature: "rank_check" })],
  );
  const sql = canonicalUsageSql("default");
  const rows = (await db.query<{ id: string; feature: string }>(sql.text, sql.values)).rows;
  expect(rows.find((row) => row.id === "catalog")?.feature).toBe("rank_check");
});

test("historical operations with no separate feature keep their existing projection", async () => {
  await seedTestUsage(db, { id: "historical", feature: "keyword_research", costCents: 2 });
  const sql = canonicalUsageSql("default");
  const rows = (await db.query<{ id: string; feature: string }>(sql.text, sql.values)).rows;
  expect(rows.find((row) => row.id === "historical")?.feature).toBe("keyword_research");
});

test("lifetime spend requires positive measured budget on uncached usage for this project", async () => {
  query.mockImplementation(async (sql: Prisma.Sql) => (await db.query(sql.text, sql.values)).rows);
  await seedTestUsage(db, { projectId: "other_project", budgetCents: 10 });
  await seedTestUsage(db, { cached: true, budgetCents: 10 });
  await seedTestUsage(db, { costCents: 10, budgetCents: 0 });
  await seedTestUsage(db, { id: "pending", budgetCents: 10 });
  await db.exec(`
    UPDATE metering_operation SET state='pending' WHERE operation_id='pending';
    UPDATE metering_measurement SET certainty='estimated' WHERE receipt_pk='pending';
  `);
  await expect(hasConfirmedProviderSpend("project_1")).resolves.toBe(false);

  await seedTestUsage(db, {
    budgetCents: 0.125,
    costCents: 0,
    createdAt: "2020-01-01T00:00:00Z",
    failed: true,
  });
  await expect(hasConfirmedProviderSpend("project_1")).resolves.toBe(true);
});
