import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const migration = readFileSync(
  "prisma/migrations/20261210234500_alert_event_subjects/migration.sql",
  "utf8",
);

let sql: PGlite;
beforeAll(async () => {
  sql = new PGlite();
  await sql.waitReady;
});
afterAll(async () => sql.close());

// The deployed shape before this migration, with queued keyword events already present.
beforeEach(async () => {
  await sql.exec(`
    DROP SCHEMA public CASCADE;
    CREATE SCHEMA public;
    CREATE TYPE "AlertConditionType" AS ENUM ('position_drop');
    CREATE TYPE "AlertTargetType" AS ENUM ('keyword', 'tag', 'all');
    CREATE TABLE "alert_rules" ("id" text PRIMARY KEY);
    CREATE TABLE "triggered_alerts" (
      "publicId" text UNIQUE,
      "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "createdAt" timestamp NOT NULL DEFAULT now(),
      "ruleId" text NOT NULL REFERENCES "alert_rules" ON DELETE CASCADE,
      "keywordId" text NOT NULL,
      "rankCheckId" text,
      UNIQUE ("ruleId", "keywordId", "rankCheckId")
    );
    INSERT INTO "alert_rules" VALUES ('rule_1'), ('rule_2');
    INSERT INTO "triggered_alerts" ("publicId", "ruleId", "keywordId", "rankCheckId") VALUES
      ('queued_checked', 'rule_1', 'keyword_1', 'check_1'),
      ('queued_unchecked', 'rule_1', 'keyword_1', NULL);
    BEGIN;
    ${migration}
    COMMIT;
  `);
});

function insert(columns: Record<string, string | null>) {
  const names = Object.keys(columns);
  return sql.query(
    `INSERT INTO "triggered_alerts" (${names.map((name) => `"${name}"`).join(", ")})
     VALUES (${names.map((_, index) => `$${index + 1}`).join(", ")})`,
    Object.values(columns),
  );
}

let sequence = 0;
const keywordRow = (overrides: Record<string, string | null> = {}) => ({
  keywordId: "keyword_2",
  publicId: `keyword_event_${++sequence}`,
  rankCheckId: null,
  ruleId: "rule_1",
  ...overrides,
});
const propertyRow = (overrides: Record<string, string | null> = {}) => ({
  occurrenceKey: "2026-10-28",
  publicId: `property_event_${++sequence}`,
  ruleId: "rule_1",
  subjectKey: "sc-domain:example.com",
  subjectKind: "search_property",
  subjectScope: "web",
  ...overrides,
});

describe("alert event subject migration", () => {
  it("classifies existing and default inserts as keyword events in one transaction", async () => {
    await insert(keywordRow({ publicId: "old_code_insert" }));
    const rows = await sql.query(
      `SELECT "publicId", "subjectKind", "subjectKey", "subjectScope", "occurrenceKey"
       FROM "triggered_alerts" ORDER BY "publicId"`,
    );
    expect(rows.rows).toEqual(
      ["old_code_insert", "queued_checked", "queued_unchecked"].map((publicId) => ({
        occurrenceKey: null,
        publicId,
        subjectKey: null,
        subjectKind: "keyword",
        subjectScope: null,
      })),
    );
    const labels = await sql.query<{ label: string }>(
      `SELECT enumlabel AS label FROM pg_enum ORDER BY enumtypid, enumsortorder`,
    );
    expect(labels.rows.map(({ label }) => label)).toEqual(
      expect.arrayContaining(["ai_search_metric_change", "search_property", "keyword"]),
    );
  });

  it("stores nullable neutral rule parameters and accepts only known directions", async () => {
    const row = await sql.query(
      'SELECT "metric", "direction", "windowDays", "minVolume" FROM "alert_rules" WHERE id = $1',
      ["rule_1"],
    );
    expect(row.rows).toEqual([
      { metric: null, direction: null, windowDays: null, minVolume: null },
    ]);
    await expect(
      sql.query(
        'UPDATE "alert_rules" SET "metric" = $1, "direction" = $2, "windowDays" = $3, "minVolume" = $4 WHERE id = $5 RETURNING "direction"',
        ["ctr", "rise", 28, 0, "rule_1"],
      ),
    ).resolves.toMatchObject({ rows: [{ direction: "rise" }] });
    await expect(
      sql.exec(`UPDATE "alert_rules" SET "direction" = 'sideways'`),
    ).rejects.toMatchObject({ code: "22P02" });
  });

  it.each([
    [null, "drop", 7, 0],
    ["clicks", null, 7, 0],
    ["clicks", "drop", null, 0],
    ["clicks", "drop", 7, null],
    ["clicks", "drop", 14, 0],
    ["clicks", "drop", 7, -1],
  ])("rejects incomplete or invalid rule parameters (%s, %s, %s, %s)", async (...params) => {
    await expect(
      sql.query(
        'UPDATE "alert_rules" SET "metric" = $1, "direction" = $2, "windowDays" = $3, "minVolume" = $4',
        params,
      ),
    ).rejects.toMatchObject({ code: "23514", constraint: "alert_rules_metric_params_check" });
  });

  it("rejects a metric outside the enum", async () => {
    await expect(
      sql.exec(
        `UPDATE "alert_rules" SET "metric" = 'position', "direction" = 'drop', "windowDays" = 7, "minVolume" = 0`,
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });

  it("accepts each documented shape, including a keyword event whose rank check was deleted", async () => {
    await expect(insert(keywordRow())).resolves.toBeDefined();
    await expect(insert(keywordRow({ rankCheckId: "check_9" }))).resolves.toBeDefined();
    await expect(insert(propertyRow())).resolves.toBeDefined();
  });

  it.each([
    ["keyword without a keyword", keywordRow({ keywordId: null })],
    ["keyword with a subject key", keywordRow({ subjectKey: "sc-domain:example.com" })],
    ["keyword with a subject scope", keywordRow({ subjectScope: "web" })],
    ["keyword with an occurrence", keywordRow({ occurrenceKey: "2026-10-28" })],
    ["property with a keyword", propertyRow({ keywordId: "keyword_2" })],
    ["property with a rank check", propertyRow({ rankCheckId: "check_1" })],
    ["property without a subject key", propertyRow({ subjectKey: null })],
    ["property without a scope", propertyRow({ subjectScope: null })],
    ["property without an occurrence", propertyRow({ occurrenceKey: null })],
  ])("rejects a %s", async (_name, row) => {
    await expect(insert(row)).rejects.toMatchObject({
      code: "23514",
      constraint: "triggered_alerts_subject_check",
    });
  });

  it("rejects a later kind until the constraint gains a branch for it", async () => {
    await expect(insert(propertyRow({ subjectKind: "social_profile" }))).rejects.toMatchObject({
      code: "22P02",
    });
    // An enum value added without a CHECK branch must not pass as any existing kind.
    await sql.exec(`ALTER TYPE "AlertSubjectKind" ADD VALUE 'social_profile'`);
    await expect(insert(propertyRow({ subjectKind: "social_profile" }))).rejects.toMatchObject({
      code: "23514",
      constraint: "triggered_alerts_subject_check",
    });
  });

  it("allows one event per rule, subject, scope and occurrence", async () => {
    await insert(propertyRow());
    await expect(insert(propertyRow())).rejects.toMatchObject({
      code: "23505",
      constraint: "triggered_alerts_subject_occurrence_key",
    });
    await expect(insert(propertyRow({ subjectScope: "discover" }))).resolves.toBeDefined();
    await expect(insert(propertyRow({ occurrenceKey: "2026-10-29" }))).resolves.toBeDefined();
    await expect(insert(propertyRow({ ruleId: "rule_2" }))).resolves.toBeDefined();
    await expect(
      insert(propertyRow({ subjectKey: "sc-domain:example.org" })),
    ).resolves.toBeDefined();
  });

  it("keeps keyword events on their existing key, outside the partial index", async () => {
    await insert(keywordRow({ keywordId: "keyword_1", rankCheckId: null }));
    await expect(
      insert(keywordRow({ keywordId: "keyword_1", rankCheckId: "check_1" })),
    ).rejects.toMatchObject({ code: "23505", constraint: expect.not.stringMatching(/subject/) });
    const index = await sql.query<{ predicate: string }>(
      `SELECT pg_get_expr(i.indpred, i.indrelid) AS predicate FROM pg_index i
       JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = 'triggered_alerts_subject_occurrence_key'`,
    );
    expect(index.rows).toEqual([{ predicate: `("subjectKind" <> 'keyword'::"AlertSubjectKind")` }]);
  });
});

it("checks item position and uniqueness and cascades item deletion from the parent rule", async () => {
  const event = propertyRow();
  await insert(event);
  const statement = `
    INSERT INTO triggered_alert_items
    SELECT $1, id, "ruleId", "subjectScope", 'https://example.com/guide',
      encode(sha256(convert_to('https://example.com/guide', 'UTF8')), 'hex'), $2, 200, 150, 200, -0.25
    FROM triggered_alerts WHERE "publicId" = $3
  `;
  await expect(sql.query(statement, ["bad", 0, event.publicId])).rejects.toMatchObject({
    constraint: "triggered_alert_items_position_check",
  });
  await sql.query(statement, ["one", 1, event.publicId]);
  await expect(sql.query(statement, ["repeat", 2, event.publicId])).rejects.toMatchObject({
    constraint: "triggered_alert_items_triggeredAlertId_itemKeyHash_key",
  });
  await sql.query("DELETE FROM alert_rules WHERE id = $1", [event.ruleId]);
  expect((await sql.query("SELECT id FROM triggered_alert_items")).rows).toEqual([]);
});

it("stores an untruncated URL larger than a B-tree key and refuses a mismatched digest", async () => {
  const event = propertyRow();
  await insert(event);
  const page =
    "https://example.com/" + Array.from({ length: 166 }, () => crypto.randomUUID()).join("");
  const insertItem = `
    INSERT INTO triggered_alert_items
    SELECT $1, id, "ruleId", "subjectScope", $2, $3, 1, 200, 150, 200, -0.25
    FROM triggered_alerts WHERE "publicId" = $4
  `;
  await expect(
    sql.query(insertItem, ["bad-hash", page, "0".repeat(64), event.publicId]),
  ).rejects.toMatchObject({
    constraint: "triggered_alert_items_key_hash_check",
  });
  const sha256 = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(page));
  await sql.query(insertItem, [
    "long-url",
    page,
    Buffer.from(sha256).toString("hex"),
    event.publicId,
  ]);
  expect((await sql.query('SELECT "itemKey" FROM triggered_alert_items')).rows).toEqual([
    { itemKey: page },
  ]);
});
