import assert from "node:assert/strict";
import test from "node:test";
import { assertMigrationDiff, verifyAlertStorageIndexes, verifyAlertSubjectIndex, verifyMigrationDiff, verifyMeteringProjectIndex, verifyRetiredScheduleColumns } from "./migration-diff.mjs";

const empty = { status: 0, stdout: "-- This is an empty migration.\n" };
const sql = '-- DropForeignKey\nALTER TABLE "fixture" DROP CONSTRAINT "fixture_reference";';

test("requires exact complete SQL and matching drift status", () => {
  assert.doesNotThrow(() => assertMigrationDiff(empty, ""));
  assert.doesNotThrow(() => assertMigrationDiff({ status: 2, stdout: `${sql}\n` }, sql));
  for (const result of [
    { status: 0, stdout: sql }, { status: 2, stdout: empty.stdout },
    { status: 2, stdout: `${sql}\nDROP TABLE users;` },
    { status: 2, stdout: sql.replace("fixture_reference", "other_reference") },
    { status: 2, stdout: `${sql}\n-- hidden additional output` },
    { status: 2, stdout: sql, signal: "SIGTERM" },
    { status: 2, stdout: sql, error: new Error("spawn failed") },
    { status: 1, stdout: sql }, { status: null, stdout: sql },
  ]) assert.throws(() => assertMigrationDiff(result, sql));
  for (const result of [{ status: 0, stdout: "" }, { status: 0, stdout: sql }, { status: 2, stdout: sql }]) {
    assert.throws(() => assertMigrationDiff(result, ""));
  }
});

test("validates additional constraints before diff, closes the client and never executes DDL", async () => {
  const trace = [];
  const env = { DIRECT_URL: "postgresql://fixture:fixture@127.0.0.1/fixture?schema=owned_fixture" };
  const options = {
    createClient: () => ({ connect: async () => trace.push("connect"), end: async () => trace.push("end") }),
    verifyAdditional: async (_client, schema) => { trace.push(schema); return ""; },
    verifyIncidentIndex: async () => { trace.push("incident index"); },
    verifyProjectIndex: async () => { trace.push("project index"); },
    verifySubjectIndex: async () => { trace.push("subject index"); },
    verifyStorageIndexes: async () => { trace.push("storage indexes"); },
    verifyScheduleColumns: async () => { trace.push("schedule columns"); },
    capture: (command, args) => {
      trace.push(command);
      assert.deepEqual(args, ["prisma", "migrate", "diff", "--from-config-datasource", "--to-schema", "./prisma/schema", "--script", "--exit-code"]);
      return empty;
    },
  };
  await verifyMigrationDiff(env, options);
  assert.deepEqual(trace, ["connect", "owned_fixture", "schedule columns", "incident index", "project index", "subject index", "storage indexes", "end", "npx"]);
  trace.length = 0;
  await assert.rejects(verifyMigrationDiff(env, { ...options,
    verifyAdditional: async () => { trace.push("missing constraint"); throw new Error("missing constraint"); },
  }), /missing constraint/);
  assert.deepEqual(trace, ["connect", "missing constraint", "end"]);
});

test("requires the retired schedule columns and their partial index to be absent", async () => {
  const queries = [];
  const client = (rows) => ({ query: async (sql, parameters) => { queries.push(parameters); return { rows }; } });
  assert.equal(await verifyRetiredScheduleColumns(client([]), "fixture"), undefined);
  assert.deepEqual(queries, [["fixture"]]);
  for (const rows of [
    [{ table: "check_schedules", name: "isDefault" }],
    [{ table: "projects", name: "domainRatingEnabled" }],
    [{ table: "projects", name: "sitemapMonitoringEnabled" }],
    [{ table: "check_schedules", name: "check_schedules_one_default_per_project" }],
  ]) {
    await assert.rejects(verifyRetiredScheduleColumns(client(rows), "fixture"), /still present/);
  }
});

test("requires the ready partial project index, including expression and predicate", async () => {
  const good = { valid: true, ready: true, unique: false, method: "btree", keys: 4,
    namespace: "namespace", project: "((input -> 'scope'::text) ->> 'group'::text)",
    created: "created_at", operation: "operation_pk",
    predicate: "(((input ->> 'fundingSource'::text) = 'platform'::text) AND ((input ->> 'surface'::text) = 'app'::text))" };
  const client = (rows) => ({ query: async () => ({ rows }) });
  await verifyMeteringProjectIndex(client([good]), "fixture");
  for (const rows of [[], [{ ...good, ready: false }], [{ ...good, valid: false }],
    [{ ...good, project: "namespace" }], [{ ...good, predicate: null }]])
    await assert.rejects(verifyMeteringProjectIndex(client(rows), "fixture"), /migration contract/);
});

test("requires the partial alert subject index over non-keyword rows only", async () => {
  const good = { name: "triggered_alerts_subject_occurrence_key", unique: true, valid: true,
    ready: true, method: "btree", keyCount: 5, hasExpressions: false,
    predicate: `("subjectKind" <> 'keyword'::"AlertSubjectKind")`,
    columns: ["ruleId", "subjectKind", "subjectKey", "subjectScope", "occurrenceKey"] };
  const client = (rows) => ({ query: async () => ({ rows }) });
  await verifyAlertSubjectIndex(client([good]), "fixture");
  // A per-test schema off the search path qualifies the enum type.
  const qualified = `("subjectKind" <> 'keyword'::fixture."AlertSubjectKind")`;
  await verifyAlertSubjectIndex(client([{ ...good, predicate: qualified }]), "fixture");
  await verifyAlertSubjectIndex(
    client([{ ...good, predicate: `("subjectKind" <> 'keyword'::"Fix Ture"."AlertSubjectKind")` }]),
    "Fix Ture",
  );
  for (const rows of [[], [{ ...good, unique: false }], [{ ...good, predicate: null }],
    [{ ...good, predicate: `("subjectKind" <> 'keyword'::other."AlertSubjectKind")` }],
    [{ ...good, columns: good.columns.slice(0, 4), keyCount: 4 }], [{ ...good, valid: false }]])
    await assert.rejects(verifyAlertSubjectIndex(client(rows), "fixture"), /migration contract/);
});

test("requires every storage index in its exact key order", async () => {
  const good = [
    ["alert_evaluation_runs_finishedAt_idx", "alert_evaluation_runs", false, ["finishedAt"]],
    ["alert_evaluation_runs_ruleId_finishedAt_idx", "alert_evaluation_runs", false, ["ruleId", "finishedAt"]],
    ["triggered_alert_items_ruleId_subjectScope_itemKeyHash_idx", "triggered_alert_items", false, ["ruleId", "subjectScope", "itemKeyHash"]],
    ["triggered_alert_items_triggeredAlertId_itemKeyHash_key", "triggered_alert_items", true, ["triggeredAlertId", "itemKeyHash"]],
    ["triggered_alert_items_triggeredAlertId_position_idx", "triggered_alert_items", false, ["triggeredAlertId", "position"]],
    ["triggered_alerts_createdAt_idx", "triggered_alerts", false, ["createdAt"]],
  ].map(([name, table, unique, columns]) => ({
    name, table, unique, columns, valid: true, ready: true, method: "btree", predicate: null,
    attributeCount: columns.length,
  }));
  const db = (rows) => ({ query: async () => ({ rows }) });
  await verifyAlertStorageIndexes(db(good), "fixture");
  for (const [index, row] of good.entries()) {
    await assert.rejects(verifyAlertStorageIndexes(db(good.filter((_, i) => i !== index)), "fixture"), /migration contract/);
    const altered = good.with(index, { ...row, ready: false });
    await assert.rejects(verifyAlertStorageIndexes(db(altered), "fixture"), /migration contract/);
  }
  await assert.rejects(verifyAlertStorageIndexes(db(good.with(2, {
    ...good[2], columns: ["ruleId", "itemKeyHash", "subjectScope"],
  })), "fixture"), /migration contract/);
});
