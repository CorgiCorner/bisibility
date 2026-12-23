import { describe, expect, it, vi } from "vitest";
import {
  databaseErrorReason,
  isTransientDatabaseReadError,
  retryTransientDatabaseRead,
} from "./transient-read";

describe("connection read recovery boundary", () => {
  it("recovers a nested driver failure without exceeding two reads", async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce({ meta: { driverAdapterError: { cause: { originalCode: "08006" } } } })
      .mockResolvedValueOnce("snapshot");
    await expect(retryTransientDatabaseRead(read)).resolves.toEqual({
      ok: true,
      value: "snapshot",
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("stops after two failed reads", async () => {
    const read = vi.fn().mockRejectedValue({ code: "P2024" });
    await expect(retryTransientDatabaseRead(read)).resolves.toEqual({ ok: false });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    { meta: { driverAdapterError: { cause: { originalCode: "EHOSTUNREACH" } } } },
    new Error("Invalid database read invocation:\nread EHOSTUNREACH"),
  ])("handles an unreachable database host within the retry limit", async (failure) => {
    const read = vi.fn().mockRejectedValue(failure);
    await expect(retryTransientDatabaseRead(read)).resolves.toEqual({ ok: false });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([
    "Connection terminated due to connection timeout",
    "Connection terminated unexpectedly",
    "connection timeout",
    "server closed the connection unexpectedly",
    "timeout acquiring a connection",
    "timeout exceeded when trying to connect",
  ])("recognizes a known connection line after Prisma context: %s", (message) => {
    expect(
      isTransientDatabaseReadError(new Error(`Invalid database read invocation:\n${message}`)),
    ).toBe(true);
  });

  it("does not repeat unknown, schema, credentials or transaction failures", async () => {
    for (const failure of [
      new Error("provider operation timeout exceeded"),
      new Error("query input contains Connection terminated due to connection timeout"),
      { code: "P1000" },
      { code: "P2021" },
      { code: "P2028" },
      { code: "P2034" },
    ]) {
      const read = vi.fn().mockRejectedValue(failure);
      await expect(retryTransientDatabaseRead(read)).rejects.toBe(failure);
      expect(read).toHaveBeenCalledOnce();
    }
  });

  it("ignores accessors and handles cyclic causes without throwing or invoking code", () => {
    const getter = vi.fn(() => {
      throw new Error("must not run");
    });
    const failure = Object.defineProperty({ cause: null as unknown }, "code", { get: getter });
    failure.cause = failure;
    expect(isTransientDatabaseReadError(failure)).toBe(false);
    expect(getter).not.toHaveBeenCalled();
  });
});

describe("log reason of a storage failure", () => {
  it.each([
    [Object.assign(new Error("open './prisma/ca.pem'"), { code: "ENOENT" }), "ENOENT"],
    [
      { code: "P2010", meta: { driverAdapterError: { cause: { originalCode: "42P01" } } } },
      "P2010, 42P01",
    ],
    [
      new Error("Invalid invocation:\ntimeout exceeded when trying to connect"),
      "timeout exceeded when trying to connect",
    ],
    [{ code: "EAI_AGAIN" }, "EAI_AGAIN"],
    [new Error("wrapped", { cause: { ok: false, cause: { code: "P2028" } } }), "P2028"],
  ])("names %o by its published code or fixed message", (error, reason) => {
    expect(databaseErrorReason(error)).toBe(reason);
  });

  it.each([
    new Error("password authentication failed for user app"),
    Object.assign(new Error("x"), { code: "customer@example.com" }),
    Object.assign(new Error("x"), { code: "HELLO" }),
    "postgresql://app:secret@example.com/app",
    null,
  ])("never repeats free text", (error) => {
    expect(databaseErrorReason(error)).toBe("unknown");
  });
});
