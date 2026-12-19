import { describe, expect, it, vi } from "vitest";
import {
  deferredValidationEnvironment,
  nonPublicMigrationSchema,
  repairPublicPinnedRoutines,
} from "./migration-routine-scopes";

const base = "postgresql://fixture:fixture@db.example.test/bisibility";
const custom = {
  DIRECT_URL: `${base}?schema=bisibility_e2e`,
  DATABASE_URL: `${base}?schema=bisibility_e2e`,
};

function fakeClient(rows: Array<{ proname: string; proconfig: string[] | null }>) {
  const queries: string[] = [];
  const client = {
    connect: vi.fn(async () => undefined),
    end: vi.fn(async () => undefined),
    query: vi.fn(async (sql: string) => {
      queries.push(sql.trim().split(/\s+/u).slice(0, 2).join(" "));
      return { rows: sql.includes("pg_proc") ? rows : [] };
    }),
  };
  return { client, queries, createClient: vi.fn(() => client as never) };
}

describe("migration schema", () => {
  it.each([
    [{ DIRECT_URL: `${base}?schema=public` }, null],
    [{ DIRECT_URL: base }, null],
    [{}, null],
    [custom, "bisibility_e2e"],
    [{ DATABASE_URL: `${base}?schema=tenant_a` }, "tenant_a"],
    [{ DIRECT_URL: `${base}?schema=public`, DATABASE_URL: `${base}?schema=tenant_a` }, null],
  ])("reads the schema Prisma migrates %#", (env, expected) => {
    expect(nonPublicMigrationSchema(env)).toBe(expected);
  });

  it("defers body validation only in a copied migration URL and keeps existing options", () => {
    const env = {
      ...custom,
      DIRECT_URL: `${custom.DIRECT_URL}&options=-c%20statement_timeout%3D30000`,
    };
    const prepared = deferredValidationEnvironment(env);
    expect(new URL(prepared.DIRECT_URL).searchParams.get("options")).toBe(
      "-c statement_timeout=30000 -c check_function_bodies=off",
    );
    expect(prepared.DATABASE_URL).toBe(env.DATABASE_URL);
    expect(env.DIRECT_URL).not.toContain("check_function_bodies");
  });

  it("derives the migration URL from DATABASE_URL when DIRECT_URL is absent", () => {
    const prepared = deferredValidationEnvironment({ DATABASE_URL: custom.DATABASE_URL });
    expect(new URL(prepared.DIRECT_URL).searchParams.get("schema")).toBe("bisibility_e2e");
    expect(new URL(prepared.DIRECT_URL).searchParams.get("options")).toBe(
      "-c check_function_bodies=off",
    );
  });
});

describe("public-pinned routine repair", () => {
  it("does not connect for the public schema", async () => {
    const { createClient } = fakeClient([]);
    await repairPublicPinnedRoutines({ DIRECT_URL: `${base}?schema=public` }, { createClient });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("re-scopes routines still pinned to public in one transaction", async () => {
    const { client, queries, createClient } = fakeClient([
      {
        proname: "measurement_snapshot_binding_insert",
        proconfig: ["search_path=public, pg_temp"],
      },
      {
        proname: "measurement_snapshot_native_insert",
        proconfig: ['search_path="bisibility_e2e", pg_temp'],
      },
    ]);
    await repairPublicPinnedRoutines(custom, { createClient });
    expect(createClient).toHaveBeenCalledWith(custom.DIRECT_URL);
    expect(queries).toEqual(["BEGIN", "SELECT p.proname,", "ALTER FUNCTION", "COMMIT"]);
    expect(client.query).toHaveBeenCalledWith(
      'ALTER FUNCTION "bisibility_e2e"."measurement_snapshot_binding_insert"() SET search_path TO "bisibility_e2e", pg_temp',
    );
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("commits without changes before the routines exist", async () => {
    const { queries, createClient } = fakeClient([]);
    await repairPublicPinnedRoutines(custom, { createClient });
    expect(queries).toEqual(["BEGIN", "SELECT p.proname,", "COMMIT"]);
  });

  it.each([
    [["search_path=other, pg_temp"]],
    [null],
    [["search_path=public, pg_temp", "search_path=public"]],
  ])("fails closed on an unexpected configured scope %#", async (proconfig) => {
    const { client, queries, createClient } = fakeClient([
      { proname: "measurement_snapshot_binding_insert", proconfig },
    ]);
    await expect(repairPublicPinnedRoutines(custom, { createClient })).rejects.toThrow(
      "unexpected configured search path",
    );
    expect(queries).toEqual(["BEGIN", "SELECT p.proname,", "ROLLBACK"]);
    expect(client.end).toHaveBeenCalledOnce();
  });
});
