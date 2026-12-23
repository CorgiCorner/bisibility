const CONNECTION_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08006",
  "53300",
  "57P01",
  "57P02",
  "57P03",
  "P1001",
  "P1002",
  "P1017",
  "P2024",
  "P2037",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
]);
const CONNECTION_MESSAGES = new Set([
  "connection terminated due to connection timeout",
  "connection terminated unexpectedly",
  "connection timeout",
  "read ehostunreach",
  "server closed the connection unexpectedly",
  "timeout acquiring a connection",
  "timeout exceeded when trying to connect",
]);

function ownValue(value: object, key: string): unknown {
  try {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
  } catch {
    return undefined;
  }
}

/** The error and what it wraps. Prisma keeps the driver failure under `meta`. */
function* errorChain(error: unknown): Generator<object> {
  const pending: unknown[] = [error];
  const seen = new Set<object>();
  for (let index = 0; index < pending.length && index < 16; index += 1) {
    const candidate = pending[index];
    if (candidate === null || typeof candidate !== "object" || seen.has(candidate)) continue;
    seen.add(candidate);
    yield candidate;
    for (const key of ["cause", "meta", "driverAdapterError"]) {
      pending.push(ownValue(candidate, key));
    }
  }
}

function errorCodes(candidate: object): string[] {
  return [ownValue(candidate, "code"), ownValue(candidate, "originalCode")].filter(
    (code) => typeof code === "string",
  );
}

/** The pool reports these without a code, and Prisma may prepend query context. */
function connectionMessage(candidate: object): string | undefined {
  const message = ownValue(candidate, "message");
  if (typeof message !== "string") return undefined;
  return message
    .split("\n")
    .map((line) => line.trim().toLowerCase())
    .find((line) => CONNECTION_MESSAGES.has(line));
}

/** Recognizes connection failures, not authorization, schema or transaction conflicts. */
export function isTransientDatabaseReadError(error: unknown): boolean {
  for (const candidate of errorChain(error)) {
    if (errorCodes(candidate).some((code) => CONNECTION_CODES.has(code.toUpperCase()))) return true;
    if (connectionMessage(candidate)) return true;
  }
  return false;
}

// Prisma codes, SQLSTATE and Node system errors.
const PUBLISHED_CODE = /^(?:P\d{4}|(?=\D*\d)[0-9A-Z]{5}|E[A-Z0-9_]{2,40})$/;

/** Names a storage failure for a log line. Error text can hold query values, so it never leaves. */
export function databaseErrorReason(error: unknown): string {
  const reasons = new Set<string>();
  for (const candidate of errorChain(error)) {
    for (const code of errorCodes(candidate)) if (PUBLISHED_CODE.test(code)) reasons.add(code);
    const message = connectionMessage(candidate);
    if (message) reasons.add(message);
  }
  return [...reasons].join(", ") || "unknown";
}

export type DatabaseRead<T> = { ok: true; value: T } | { ok: false };

/** Only for read operations: one short retry, never replay a command or repair data. */
export async function retryTransientDatabaseRead<T>(
  read: () => Promise<T>,
  isTransient: (error: unknown) => boolean = isTransientDatabaseReadError,
): Promise<DatabaseRead<T>> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return { ok: true, value: await read() };
    } catch (error) {
      if (!isTransient(error)) throw error;
      if (attempt === 2) return { ok: false };
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  return { ok: false };
}
