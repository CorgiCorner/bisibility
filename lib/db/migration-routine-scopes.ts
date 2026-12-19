import pg from "pg";
import { databaseConnectionConfig, databaseSchemaFromUrl } from "./schema-config.mjs";

/**
 * Trigger routines whose historical migration (`20261021205432_snapshot_extension_platform`)
 * pins `search_path = public, pg_temp`. Applied migrations keep their checksums, so a database
 * on another schema re-scopes these routines after migrating instead of editing that SQL.
 */
export const PUBLIC_PINNED_ROUTINES = [
  "measurement_snapshot_binding_insert",
  "measurement_snapshot_native_insert",
] as const;

const PUBLIC_SCOPE = "search_path=public,pg_temp";

type Environment = Record<string, string | undefined>;
type Database = Pick<pg.Client, "connect" | "query" | "end">;

/** The URL `prisma migrate deploy` uses, in the same order as `prisma.config.ts`. */
function migrationUrl(env: Environment) {
  return env.DIRECT_URL ?? env.DATABASE_URL;
}

/** The schema migrations write to, or `null` for `public` (Prisma's default). */
export function nonPublicMigrationSchema(env: Environment): string | null {
  const url = migrationUrl(env);
  if (!url) return null;
  const schema = databaseSchemaFromUrl(url);
  return schema && schema !== "public" ? schema : null;
}

/**
 * A copy of the environment whose migration URL defers function body validation, so the pinned
 * routines can be created on a schema where `public` has no matching tables.
 */
export function deferredValidationEnvironment<T extends Environment>(
  env: T,
): T & { DIRECT_URL: string } {
  const value = migrationUrl(env);
  if (!value) throw new Error("DIRECT_URL or DATABASE_URL is required.");
  const url = new URL(value);
  url.searchParams.set(
    "options",
    [url.searchParams.get("options"), "-c check_function_bodies=off"].filter(Boolean).join(" "),
  );
  return { ...env, DIRECT_URL: url.href };
}

function configuredScopes(config: string[] | null) {
  return (config ?? [])
    .filter((value) => value.startsWith("search_path="))
    .map((value) => value.replaceAll(/[\s"]/gu, ""));
}

/**
 * Points the public-pinned routines at the migrated schema. Routines not created yet are skipped;
 * one already scoped to the schema is left alone; any other configured scope fails closed.
 */
export async function repairPublicPinnedRoutines(
  env: Environment,
  {
    createClient = (url: string): Database =>
      new pg.Client({ connectionString: url, ...databaseConnectionConfig(url) }),
  } = {},
) {
  const schema = nonPublicMigrationSchema(env);
  const url = migrationUrl(env);
  if (!schema || !url) return;
  const client = createClient(url);
  await client.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT p.proname, p.proconfig FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = $1 AND p.proname = ANY($2::text[]) AND p.pronargs = 0 AND p.prokind = 'f'`,
      [schema, PUBLIC_PINNED_ROUTINES],
    );
    const target = `search_path=${schema},pg_temp`;
    for (const row of rows) {
      const scopes = configuredScopes(row.proconfig);
      if (scopes.length === 1 && scopes[0] === target) continue;
      if (scopes.length !== 1 || scopes[0] !== PUBLIC_SCOPE) {
        throw new Error(`Routine ${row.proname} has an unexpected configured search path.`);
      }
      // The schema name passed `databaseSchemaFromUrl`, which allows only plain identifiers.
      await client.query(
        `ALTER FUNCTION "${schema}"."${row.proname}"() SET search_path TO "${schema}", pg_temp`,
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
