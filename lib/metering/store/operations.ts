import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  Operation,
  OperationsPage,
  OperationsQuery,
  Receipt,
  ReserveInput,
} from "@usagekit/core";
import { type Clock, InvalidInput } from "@usagekit/store";
import type { PostgresDriver } from "@usagekit/store-postgres";
import { canonical, decode, timestamp } from "./codec";
import { type Counters, Prisma, type Sql } from "./host-sql";
import type { OperationRow } from "./records";

type Cursor = { query: string; watermark: string; offset: number; asOf: string; expiresAt: number };
type ReadSql = Pick<Sql, "query">;

// Keep the batched reader out of the immutable accounting migration inputs.
type ReceiptBody = { body: unknown };

function operationWithReceipts(row: OperationRow, receipts: readonly ReceiptBody[]): Operation {
  let lease: Operation["lease"] = null;
  if (row.lease_id) {
    if (!row.lease_holder || !row.lease_expires_at) throw new Error("Incomplete stored lease");
    lease = {
      leaseId: row.lease_id,
      holder: row.lease_holder,
      expiresAt: timestamp(row.lease_expires_at),
    };
  }
  return {
    ...decode<ReserveInput>(row.input),
    state: row.state,
    version: row.version,
    reservationExpiresAt: timestamp(row.reservation_expires_at),
    budgetEpochs: decode(row.budget_epochs),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    receipts: receipts.map((r) => decode<Receipt>(r.body)),
    lease,
  };
}

async function hydrateOperations(
  sql: ReadSql,
  rows: readonly OperationRow[],
): Promise<Operation[]> {
  if (rows.length === 0) return [];
  const keys = rows.map(({ operation_pk }) => operation_pk);
  const receipts = await sql.query<ReceiptBody & { operation_pk: string }>(Prisma.sql`
    SELECT operation_pk, body
    FROM metering_receipt
    WHERE operation_pk = ANY(${keys}::text[])
    ORDER BY operation_pk, sequence
  `);
  const byOperation = new Map<string, ReceiptBody[]>();
  for (const receipt of receipts) {
    const history = byOperation.get(receipt.operation_pk);
    if (history) history.push(receipt);
    else byOperation.set(receipt.operation_pk, [receipt]);
  }
  return rows.map((row) => operationWithReceipts(row, byOperation.get(row.operation_pk) ?? []));
}

function sign(secret: string, body: string) {
  return createHmac("sha256", secret).update(`operations:${body}`).digest("base64url");
}

async function cursorKey(sql: ReadSql) {
  const [row] = await sql.query<{ value: string }>(
    Prisma.sql`SELECT value FROM metering_metadata WHERE key='cursor_key'`,
  );
  if (!row) throw new Error("Missing metering cursor key");
  return row.value;
}

export function operationsReader(clock: Clock, secret?: string) {
  const open = (cursor: string, identity: string, signingKey: string): Cursor => {
    try {
      const parts = cursor.split(".");
      if (parts.length !== 2) throw new Error();
      const [body, signature] = parts as [string, string],
        actual = Buffer.from(signature),
        expected = Buffer.from(sign(signingKey, body));
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
        throw new Error();
      const snapshot = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Cursor;
      if (snapshot.query !== identity || snapshot.expiresAt <= clock.now().getTime())
        throw new Error();
      return snapshot;
    } catch {
      throw new InvalidInput("cursor", "unknown cursor or query mismatch");
    }
  };
  return async (sql: ReadSql, q: OperationsQuery): Promise<OperationsPage> => {
    const { cursor, ...query } = q,
      identity = canonical(query);
    let signingKey = secret;
    let snapshot: Cursor;
    if (cursor) {
      signingKey ??= await cursorKey(sql);
      snapshot = open(cursor, identity, signingKey);
    } else {
      const [watermark] = await sql.query<{ n: string }>(
        Prisma.sql`SELECT COALESCE(MAX(event_id),0) AS n FROM metering_event`,
      );
      snapshot = {
        query: identity,
        watermark: String(watermark?.n ?? 0n),
        offset: 0,
        asOf: clock.now().toISOString(),
        expiresAt: clock.now().getTime() + 300000,
      };
    }
    const previousState = Prisma.sql`(SELECT e.state FROM metering_event e WHERE e.operation_pk=o.operation_pk AND e.event_id<=${BigInt(snapshot.watermark)} ORDER BY e.event_id DESC LIMIT 1)`;
    const clauses = [
      Prisma.sql`o.namespace=${q.scope.namespace}`,
      Prisma.sql`o.created_at>=${new Date(q.from)}`,
      Prisma.sql`o.created_at<${new Date(q.to)}`,
      Prisma.sql`${previousState} IS NOT NULL`,
    ];
    if (q.states)
      clauses.push(
        q.states.length
          ? Prisma.sql`${previousState} IN (${Prisma.join(q.states)})`
          : Prisma.sql`FALSE`,
      );
    if (q.scope.kind === "principal") clauses.push(Prisma.sql`o.principal=${q.scope.principal}`);
    if (q.scope.kind === "group")
      clauses.push(Prisma.sql`o.input->'scope'->>'group'=${q.scope.group}`);
    if (q.scope.kind === "platform_pool")
      clauses.push(
        Prisma.sql`o.input->'platformPools' @> ${JSON.stringify([q.scope.poolId])}::jsonb`,
      );
    if (q.connection) clauses.push(Prisma.sql`o.input->'scope'->>'connection'=${q.connection}`);
    const limit = q.limit ?? 1000;
    const rows = await sql.query<OperationRow>(
      Prisma.sql`SELECT o.* FROM metering_operation o WHERE ${Prisma.join(clauses, " AND ")} ORDER BY o.created_at,o.operation_id LIMIT ${limit + 1} OFFSET ${snapshot.offset}`,
    );
    // The 0.4 contract freezes membership/order at the watermark and returns current records.
    const page: OperationsPage = {
      operations: await hydrateOperations(sql, rows.slice(0, limit)),
      asOf: snapshot.asOf,
      watermark: snapshot.watermark,
    };
    if (rows.length > limit) {
      const body = Buffer.from(
        JSON.stringify({ ...snapshot, offset: snapshot.offset + limit }),
      ).toString("base64url");
      signingKey ??= await cursorKey(sql);
      page.nextCursor = `${body}.${sign(signingKey, body)}`;
    }
    return page;
  };
}

export function storeOperationsReader(
  driver: PostgresDriver,
  schema: string,
  counters: Counters,
  clock: Clock,
) {
  const read = operationsReader(clock);
  return (input: OperationsQuery) =>
    driver.transaction(true, async (executor) => {
      const sql: ReadSql = {
        async query<T>(query: Prisma.Sql): Promise<T[]> {
          counters.statements++;
          const rows = await executor.query<T>({ text: query.text, values: query.values });
          counters.rowsRead += rows.length;
          return rows;
        },
      };
      await sql.query(Prisma.sql`SELECT set_config('search_path', ${`"${schema}"`}, true)`);
      return read(sql, input);
    });
}
