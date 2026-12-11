import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("adds an optional project TTL without changing existing rows and enforces bounds", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE projects (id TEXT PRIMARY KEY); CREATE TABLE agent_reports (id TEXT PRIMARY KEY); INSERT INTO projects VALUES ('existing');",
    );
    await db.exec(
      await readFile("prisma/migrations/20261016190000_project_data_cache/migration.sql", "utf8"),
    );
    expect((await db.query('SELECT "lookupCacheTtlSeconds" FROM projects')).rows).toEqual([
      { lookupCacheTtlSeconds: null },
    ]);
    await db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 86400');
    await expect(db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 0')).rejects.toThrow();
    await expect(db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 604801')).rejects.toThrow();
  } finally {
    await db.close();
  }
});

it("keeps a 1 hour to 30 day range and leaves option checks to the app schema", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE projects (id TEXT PRIMARY KEY); CREATE TABLE agent_reports (id TEXT PRIMARY KEY); INSERT INTO projects VALUES ('existing');",
    );
    await db.exec(
      await readFile("prisma/migrations/20261016190000_project_data_cache/migration.sql", "utf8"),
    );
    await db.exec(
      await readFile(
        "prisma/migrations/20261022200000_project_lookup_cache_thirty_days/migration.sql",
        "utf8",
      ),
    );
    await db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 2592000');
    await db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 1209600');
    await expect(
      db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 2592001'),
    ).rejects.toThrow();
    await expect(db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 3599')).rejects.toThrow();
    await db.exec('UPDATE projects SET "lookupCacheTtlSeconds" = 604801');
  } finally {
    await db.close();
  }
});

it("creates provider_lookup_cache with unique keys, nullable shared projectId, and cascade delete", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE projects (id TEXT PRIMARY KEY); INSERT INTO projects VALUES ('prj_1');",
    );
    await db.exec(
      await readFile(
        "prisma/migrations/20261209213000_provider_lookup_cache/migration.sql",
        "utf8",
      ),
    );
    await db.exec(`
      INSERT INTO provider_lookup_cache (id, key, "projectId", module, value, "expiresAt")
      VALUES ('row_1', 'kr:v2:prj_1:k', 'prj_1', 'keyword_research', '{"ok":true}', NOW() + INTERVAL '1 hour'),
             ('row_2', 'ai:prompt-research-v2:hash', NULL, 'prompt_research_shared', '{"ok":true}', NOW() + INTERVAL '1 hour');
    `);
    await expect(
      db.exec(`
        INSERT INTO provider_lookup_cache (id, key, "projectId", module, value, "expiresAt")
        VALUES ('row_dup', 'kr:v2:prj_1:k', 'prj_1', 'keyword_research', '{}', NOW() + INTERVAL '1 hour');
      `),
    ).rejects.toThrow();
    await db.exec("DELETE FROM projects WHERE id = 'prj_1';");
    const remaining = await db.query('SELECT id, "projectId" FROM provider_lookup_cache');
    expect(remaining.rows).toEqual([{ id: "row_2", projectId: null }]);
  } finally {
    await db.close();
  }
});
