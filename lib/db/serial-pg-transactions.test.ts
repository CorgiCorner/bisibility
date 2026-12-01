import { expect, it, vi } from "vitest";
import { withSerialPgTransactions } from "./serial-pg-transactions";

type Factory = Parameters<typeof withSerialPgTransactions>[0];
type Connection = Awaited<ReturnType<Factory["connect"]>>;
type Transaction = Awaited<ReturnType<Connection["startTransaction"]>>;
type Query = Parameters<Transaction["queryRaw"]>[0];

const adapter = { adapterName: "@prisma/adapter-pg", provider: "postgres" } as const;
const row: Awaited<ReturnType<Transaction["queryRaw"]>> = {
  columnNames: ["id"],
  columnTypes: [0],
  rows: [[1]],
};
const query = (sql: string): Query => ({ sql, args: [], argTypes: [] });

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function transactionFixture(events: string[]) {
  const tx = {
    ...adapter,
    options: { usePhantomQuery: false },
    queryRaw: vi.fn(async function (this: Transaction, { sql }: Query) {
      expect(this).toBe(tx);
      events.push(sql);
      return row;
    }),
    executeRaw: vi.fn(async function (this: Transaction, { sql }: Query) {
      expect(this).toBe(tx);
      events.push(sql);
      return 1;
    }),
    commit: vi.fn(async function (this: Transaction) {
      expect(this).toBe(tx);
      events.push("commit release");
    }),
    rollback: vi.fn(async function (this: Transaction) {
      expect(this).toBe(tx);
      events.push("rollback release");
    }),
    createSavepoint: async function (this: Transaction, name: string) {
      await this.executeRaw(query(`SAVEPOINT ${name}`));
    },
    rollbackToSavepoint: async function (this: Transaction, name: string) {
      await this.executeRaw(query(`ROLLBACK TO SAVEPOINT ${name}`));
    },
    releaseSavepoint: async function (this: Transaction, name: string) {
      await this.executeRaw(query(`RELEASE SAVEPOINT ${name}`));
    },
  } satisfies Transaction;
  return tx;
}

function factoryFixture() {
  const connection = {
    ...adapter,
    startTransaction: vi.fn<Connection["startTransaction"]>(),
    queryRaw: vi.fn<Connection["queryRaw"]>().mockResolvedValue(row),
    executeRaw: vi.fn<Connection["executeRaw"]>().mockResolvedValue(1),
    executeScript: vi.fn<Connection["executeScript"]>(),
    getConnectionInfo: vi.fn<Connection["getConnectionInfo"]>().mockReturnValue({
      schemaName: "test_schema",
      supportsRelationJoins: true,
    }),
    dispose: vi.fn<Connection["dispose"]>(),
    underlyingDriver: vi.fn<Connection["underlyingDriver"]>(),
  } satisfies Connection;
  const factory = {
    ...adapter,
    async connect() {
      expect(this).toBe(factory);
      return connection;
    },
    async connectToShadowDb() {
      return this.connect();
    },
  } satisfies Factory;
  return { factory, connection };
}

it("serializes mixed queries, savepoints, and commit on the same transaction", async () => {
  const events: string[] = [];
  const raw = transactionFixture(events);
  const { factory, connection } = factoryFixture();
  const first = deferred();
  const started = deferred();
  raw.queryRaw.mockImplementationOnce(async () => {
    events.push("first query started");
    started.resolve();
    await first.promise;
    events.push("first query finished");
    return row;
  });
  connection.startTransaction.mockResolvedValue(raw);
  const decorated = withSerialPgTransactions(factory);
  expect(decorated).toMatchObject(adapter);
  const db = await decorated.connect();
  expect(db.getConnectionInfo()).toEqual(connection.getConnectionInfo());
  const tx = await db.startTransaction();
  expect(tx).toMatchObject(adapter);
  expect(tx.options).toBe(raw.options);
  const work = Promise.all([
    tx.queryRaw(query("first query")),
    tx.executeRaw(query("write")),
    tx.queryRaw(query("last query")),
    tx.createSavepoint?.("nested"),
    tx.rollbackToSavepoint?.("nested"),
    tx.releaseSavepoint?.("nested"),
    tx.executeRaw(query("COMMIT")),
    tx.commit(),
  ]);

  await started.promise;
  const whileBlocked = [...events];
  first.resolve();
  await expect(work).resolves.toEqual([row, 1, row, undefined, undefined, undefined, 1, undefined]);
  expect(whileBlocked).toEqual(["first query started"]);
  expect(events).toEqual([
    "first query started",
    "first query finished",
    "write",
    "last query",
    "SAVEPOINT nested",
    "ROLLBACK TO SAVEPOINT nested",
    "RELEASE SAVEPOINT nested",
    "COMMIT",
    "commit release",
  ]);
});

it("propagates the original error and drains submitted work before rollback", async () => {
  const events: string[] = [];
  const raw = transactionFixture(events);
  const { factory, connection } = factoryFixture();
  const failure = new Error("query failed");
  const siblingStarted = deferred();
  const sibling = deferred();
  raw.queryRaw.mockRejectedValueOnce(failure).mockImplementationOnce(async () => {
    events.push("sibling started");
    siblingStarted.resolve();
    await sibling.promise;
    events.push("sibling finished");
    return row;
  });
  connection.startTransaction.mockResolvedValue(raw);
  const tx = await (await withSerialPgTransactions(factory).connect()).startTransaction();
  const failed = tx.queryRaw(query("failed"));
  const outstanding = tx.queryRaw(query("sibling"));

  await expect(failed).rejects.toBe(failure);
  const rollbackSql = tx.executeRaw(query("ROLLBACK"));
  const lateQuery = tx.queryRaw(query("late sibling"));
  void lateQuery.catch(() => undefined);
  const rolledBack = Promise.all([rollbackSql, tx.rollback()]);
  await siblingStarted.promise;
  const beforeRollback = [...events];
  sibling.resolve();

  await expect(outstanding).resolves.toEqual(row);
  await rolledBack;
  expect(beforeRollback).toEqual(["sibling started"]);
  expect(events).toEqual(["sibling started", "sibling finished", "ROLLBACK", "rollback release"]);
  await expect(lateQuery).rejects.toThrow("Transaction is closing");
});

it("keeps queues independent and forwards isolation levels to PrismaPg", async () => {
  const raw = transactionFixture([]);
  const other = transactionFixture([]);
  const { factory, connection } = factoryFixture();
  const first = deferred();
  raw.queryRaw.mockImplementationOnce(async () => {
    await first.promise;
    return row;
  });
  connection.startTransaction.mockResolvedValueOnce(raw).mockResolvedValueOnce(other);
  const db = await withSerialPgTransactions(factory).connect();
  const firstTx = await db.startTransaction("SERIALIZABLE");
  const pending = firstTx.queryRaw(query("blocked"));
  const secondTx = await db.startTransaction("READ COMMITTED");
  try {
    await expect(secondTx.executeRaw(query("independent write"))).resolves.toBe(1);
    await expect(db.queryRaw(query("pool read"))).resolves.toEqual(row);
    expect(connection.startTransaction.mock.calls).toEqual([["SERIALIZABLE"], ["READ COMMITTED"]]);
    expect(connection.startTransaction.mock.contexts).toEqual([connection, connection]);
    expect(other.executeRaw).toHaveBeenCalledOnce();
  } finally {
    first.resolve();
    await pending;
  }
});
