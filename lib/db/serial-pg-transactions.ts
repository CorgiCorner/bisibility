import type { PrismaPg } from "@prisma/adapter-pg";

type PrismaPgConnection = Awaited<ReturnType<PrismaPg["connect"]>>;
type PgConnection = Pick<PrismaPgConnection, keyof PrismaPgConnection>;
type Transaction = Awaited<ReturnType<PgConnection["startTransaction"]>>;
type PgFactory = Pick<PrismaPg, "adapterName" | "provider"> & {
  connect(): Promise<PgConnection>;
  connectToShadowDb(): Promise<PgConnection>;
};

function serialTransaction(transaction: Transaction): Transaction {
  // Prisma can dispatch sibling relation reads concurrently on one pg client.
  let tail = Promise.resolve();
  let closing = false;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation);
    // Each caller gets its own result, including errors. Cleanup still runs after a failure.
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function run<T>(operation: () => Promise<T>, endsTransaction = false): Promise<T> {
    if (closing) return Promise.reject(new Error("Transaction is closing"));
    if (endsTransaction) closing = true;
    return enqueue(operation);
  }

  function finish(operation: () => Promise<void>): Promise<void> {
    closing = true;
    return enqueue(operation);
  }

  function savepoint(operation?: Transaction["createSavepoint"]) {
    return operation && ((name: string) => run(() => operation.call(transaction, name)));
  }

  return {
    adapterName: transaction.adapterName,
    provider: transaction.provider,
    options: transaction.options,
    queryRaw: (query) => run(() => transaction.queryRaw(query)),
    executeRaw: (query) => {
      // Prisma sends bare COMMIT/ROLLBACK before calling the adapter's release method.
      const endsTransaction =
        query.args.length === 0 && (query.sql === "COMMIT" || query.sql === "ROLLBACK");
      return run(() => transaction.executeRaw(query), endsTransaction);
    },
    commit: () => finish(() => transaction.commit()),
    rollback: () => finish(() => transaction.rollback()),
    createSavepoint: savepoint(transaction.createSavepoint),
    rollbackToSavepoint: savepoint(transaction.rollbackToSavepoint),
    releaseSavepoint: savepoint(transaction.releaseSavepoint),
  };
}

function serialConnection(connection: PgConnection): PgConnection {
  return {
    adapterName: connection.adapterName,
    provider: connection.provider,
    queryRaw: connection.queryRaw.bind(connection),
    executeRaw: connection.executeRaw.bind(connection),
    executeScript: connection.executeScript.bind(connection),
    getConnectionInfo: connection.getConnectionInfo.bind(connection),
    dispose: connection.dispose.bind(connection),
    underlyingDriver: connection.underlyingDriver.bind(connection),
    async startTransaction(isolationLevel) {
      return serialTransaction(await connection.startTransaction(isolationLevel));
    },
  };
}

export function withSerialPgTransactions(factory: PgFactory): PgFactory {
  return {
    adapterName: factory.adapterName,
    provider: factory.provider,
    async connect() {
      return serialConnection(await factory.connect());
    },
    async connectToShadowDb() {
      return serialConnection(await factory.connectToShadowDb());
    },
  };
}
