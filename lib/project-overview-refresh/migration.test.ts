import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("creates overview schedule + metric points tables with unique project schedule and cascade delete", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE projects (id TEXT PRIMARY KEY); INSERT INTO projects VALUES ('prj_1'), ('prj_2');",
    );
    await db.exec(
      await readFile(
        "prisma/migrations/20261209223000_project_overview_refresh/migration.sql",
        "utf8",
      ),
    );
    await db.exec(`
      INSERT INTO project_overview_schedules (id, "projectId", "updatedAt")
      VALUES ('sched_1', 'prj_1', NOW());
      INSERT INTO project_overview_metric_points (id, "projectId", source, "organicTraffic", "organicKeywords")
      VALUES ('pt_1', 'prj_1', 'domain_overview', 120, 40),
             ('pt_2', 'prj_1', 'domain_overview', 155, 48),
             ('pt_3', 'prj_2', 'backlinks', NULL, NULL);
    `);
    await expect(
      db.exec(`
        INSERT INTO project_overview_schedules (id, "projectId", "updatedAt")
        VALUES ('sched_dup', 'prj_1', NOW());
      `),
    ).rejects.toThrow();

    await db.exec("DELETE FROM projects WHERE id = 'prj_1';");
    const schedules = await db.query("SELECT id FROM project_overview_schedules");
    const points = await db.query('SELECT id, "projectId" FROM project_overview_metric_points');
    expect(schedules.rows).toEqual([]);
    expect(points.rows).toEqual([{ id: "pt_3", projectId: "prj_2" }]);
  } finally {
    await db.close();
  }
});
