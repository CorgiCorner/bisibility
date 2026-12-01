import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import pg from "pg";
import { verifyAdditionalMigrationConstraints } from "./migration-diff-extension.mjs";

export function assertMigrationDiff(result, expectedScript) {
  if (result.error || result.signal || ![0, 2].includes(result.status)) {
    throw new Error("Schema drift inspection failed before a complete SQL result was available.");
  }
  const expected = expectedScript || "-- This is an empty migration.";
  if (result.status !== (expectedScript ? 2 : 0) || result.stdout?.trim() !== expected) {
    throw new Error("Schema drift differs from the independently verified migration contract.");
  }
}

/** Prisma omits partial indexes during introspection; validate the actual SQL authority. */
export async function verifyProviderIncidentIndex(client, schema) {
  const { rows } = await client.query(`
    SELECT idx.relname AS name, i.indisunique AS "unique", i.indisvalid AS valid,
      i.indisready AS ready, am.amname AS method, i.indnkeyatts::int AS "keyCount",
      i.indnatts::int AS "attributeCount", i.indexprs IS NOT NULL AS "hasExpressions",
      pg_get_expr(i.indpred, i.indrelid) AS predicate,
      ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(id, ord)
        JOIN pg_catalog.pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.id
        ORDER BY k.ord) AS columns
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class t ON t.oid=i.indrelid
    JOIN pg_catalog.pg_class idx ON idx.oid=i.indexrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid=t.relnamespace
    JOIN pg_catalog.pg_am am ON am.oid=idx.relam
    WHERE ns.nspname=$1 AND t.relname='provider_incidents' AND idx.relname IN
      ('provider_incidents_project_cause_current', 'provider_incidents_project_cause')
  `, [schema]);
  const expected = {
    name: "provider_incidents_project_cause_current", unique: true, valid: true, ready: true,
    columns: ["projectId", "cause"], predicate: '("retiredAt" IS NULL)', method: "btree",
    keyCount: 2, attributeCount: 2, hasExpressions: false,
  };
  if (!isDeepStrictEqual(rows, [expected]))
    throw new Error("SQL-owned provider incident index does not match its migration contract.");
}

/** The project/time access path is SQL-owned because Prisma cannot model expression indexes. */
export async function verifyMeteringProjectIndex(client, schema) {
  const { rows } = await client.query(`
    SELECT i.indisvalid AS valid, i.indisready AS ready, i.indisunique AS unique,
      am.amname AS method, i.indnkeyatts::int AS keys,
      pg_get_indexdef(i.indexrelid, 1, true) AS namespace,
      pg_get_indexdef(i.indexrelid, 2, true) AS project,
      pg_get_indexdef(i.indexrelid, 3, true) AS created,
      pg_get_indexdef(i.indexrelid, 4, true) AS operation,
      pg_get_expr(i.indpred, i.indrelid) AS predicate
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class t ON t.oid=i.indrelid
    JOIN pg_catalog.pg_class idx ON idx.oid=i.indexrelid
    JOIN pg_catalog.pg_namespace ns ON ns.oid=t.relnamespace
    JOIN pg_catalog.pg_am am ON am.oid=idx.relam
    WHERE ns.nspname=$1 AND t.relname='metering_operation'
      AND idx.relname='metering_operation_platform_project_created_idx'
  `, [schema]);
  const expected = {
    valid: true, ready: true, unique: false, method: "btree", keys: 4,
    namespace: "namespace", project: "((input -> 'scope'::text) ->> 'group'::text)",
    created: "created_at", operation: "operation_pk",
    predicate: "(((input ->> 'fundingSource'::text) = 'platform'::text) AND ((input ->> 'surface'::text) = 'app'::text))",
  };
  if (!isDeepStrictEqual(rows, [expected]))
    throw new Error("SQL-owned metering project index does not match its migration contract.");
}

/** Stage 2 of the schedule column retirement: the compatibility columns and their partial index are gone. */
export async function verifyRetiredScheduleColumns(client, schema) {
  const { rows } = await client.query(`
    SELECT table_name AS "table", column_name AS "name"
    FROM information_schema.columns
    WHERE table_schema = $1 AND (
      (table_name = 'check_schedules' AND column_name = 'isDefault') OR
      (table_name = 'projects' AND column_name IN ('domainRatingEnabled', 'sitemapMonitoringEnabled'))
    )
    UNION ALL
    SELECT tablename AS "table", indexname AS "name" FROM pg_catalog.pg_indexes
    WHERE schemaname = $1 AND tablename = 'check_schedules'
      AND indexname = 'check_schedules_one_default_per_project'
    ORDER BY 1, 2
  `, [schema]);
  if (rows.length !== 0)
    throw new Error("Retired schedule columns are still present after their drop migration.");
}

export async function verifyMigrationDiff(env, {
  createClient = (connectionString) => new pg.Client({ connectionString }),
  verifyAdditional = verifyAdditionalMigrationConstraints,
  verifyIncidentIndex = verifyProviderIncidentIndex,
  verifyProjectIndex = verifyMeteringProjectIndex,
  verifyScheduleColumns = verifyRetiredScheduleColumns,
  capture = spawnSync,
} = {}) {
  const schema = new URL(env.DIRECT_URL).searchParams.get("schema") || "public";
  const client = createClient(env.DIRECT_URL);
  let expectedScript;
  try {
    await client.connect();
    // Validate SQL-owned objects even when introspection would report no drift.
    expectedScript = await verifyAdditional(client, schema);
    await verifyScheduleColumns(client, schema);
    await verifyIncidentIndex(client, schema);
    await verifyProjectIndex(client, schema);
  } finally {
    await client.end();
  }
  const result = capture("npx", [
    "prisma", "migrate", "diff", "--from-config-datasource", "--to-schema", "./prisma/schema",
    "--script", "--exit-code",
  ], { env: { ...process.env, ...env }, encoding: "utf8" });
  assertMigrationDiff(result, expectedScript);
  console.log("Schema drift matches the independently verified migration contract.");
}
